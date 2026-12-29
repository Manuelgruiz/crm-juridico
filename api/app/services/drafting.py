"""Drafts of legal writings and emails from a matter's data.

The model writes; the code supplies the facts (matter, client, court, deadline, document)
and verifies every cited article against the BOE. Nothing is stored: the lawyer edits the
draft and decides whether to save it.
"""

import json
import logging
import re
from datetime import date

from pydantic import BaseModel

from app.db import Db
from app.errors import DomainError, NotFound
from app.llm import LLM, LLMError
from app.schemas import Draft, DraftRequest, LegalReference
from app.services import clients, deadlines, documents, legal_sources, matters
from app.services.legal_sources import ArticleNotFound, BoeClient, SourceUnavailable
from app.services.procedure import claimed_amount, format_euros, trial_after_opposition

logger = logging.getLogger(__name__)

COMMON = """Eres un abogado español que redacta para un despacho. Escribe en español jurídico claro y correcto.
Reglas:
- Usa SOLO los hechos que aparecen en los datos. No inventes hechos, fechas, importes ni nombres.
- No deduzcas el estado del procedimiento: no afirmes pagos, oposiciones, vistas, audiencias,
  sentencias ni fases que no estén escritos literalmente en los datos.
- Si un documento y la descripción del expediente se contradicen, prevalece el documento (es más
  reciente y oficial).
- Si dudas de un hecho, no lo afirmes: déjalo como hueco entre corchetes.
- Escribe las fechas como en un escrito: "4 de enero de 2027".
- Donde falte un dato, deja un hueco entre corchetes: [FIRMA], [NÚMERO DE COLEGIADO], [FECHA],
  [IMPORTE], [DOMICILIO]...
- No calcules fechas: usa solo las que aparecen en los datos.
- Cita artículos solo si son pertinentes, con la forma "art. N de la LEC" (o ET, LRJS, CC, CP...).
- Texto plano: párrafos separados por una línea en blanco; sin markdown.
Formato de la respuesta: la primera línea es "TÍTULO: <título o asunto>"; después una línea en
blanco y el texto completo. Nada más."""

KIND_INSTRUCTIONS = {
    "escrito": "Redacta un escrito procesal dirigido al juzgado indicado, con encabezamiento (AL JUZGADO…), "
    "identificación de la parte y del procedimiento, exposición (EXPONE), petición (SUPLICA) y lugar, "
    "fecha y firma con huecos.",
    "correo_cliente": "Redacta un correo electrónico al cliente: cercano y sin tecnicismos innecesarios, "
    "explicando la situación y los próximos pasos. Incluye un asunto como título.",
    "correo_contraria": "Redacta un correo electrónico formal y cortés a la parte contraria o su letrado, "
    "en nombre del despacho, sin reconocer hechos perjudiciales para el cliente. Incluye un asunto como título.",
}


# Procedure-specific guardrails, added only when the matter or the purpose is about them.
MONITORIO_RULE = """Procedimiento monitorio con oposición (art. 818 LEC): tras la oposición del deudor el asunto
continúa por otro juicio. Usa EXACTAMENTE el tipo de juicio del dato
"Tras la oposición, el asunto continúa por…"; si es un hueco, déjalo como hueco. No compares cuantías ni decidas tú el tipo de juicio.
Es una consecuencia legal de la cuantía: no lo atribuyas a ningún documento.
En el SUPLICA pide que se tenga por impugnada la oposición, que se continúe por ese juicio y la
condena en costas a la contraria. No pidas la nulidad de la oposición ni la ejecución del
requerimiento: tras una oposición no procede despachar ejecución."""


MONTHS = ("enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre",
          "octubre", "noviembre", "diciembre")


def spanish_date(value: date | str | None) -> str:
    """'4 de enero de 2027': the form a legal text uses (the model copies what it is given)."""
    if not value:
        return "[FECHA]"
    try:
        day = value if isinstance(value, date) else date.fromisoformat(str(value))
    except ValueError:
        return str(value)
    return f"{day.day} de {MONTHS[day.month - 1]} de {day.year}"


class DraftingFailed(DomainError):
    status_code = 502


class ModelDraft(BaseModel):
    title: str
    body: str


TITLE_LINE = re.compile(r"^\W*(t[íi]tulo|asunto)\W*:\W*(.+?)\W*$", re.IGNORECASE)


def parse_draft(raw: str, purpose: str) -> ModelDraft | None:
    """Accepts the shapes models actually return: a "TÍTULO:" line, an "ASUNTO:" line, JSON
    (bare or in a code fence) or plain text without a title. Only an empty body fails."""
    text = raw.strip()
    fenced = re.fullmatch(r"```(?:json)?\s*(.*?)\s*```", text, re.DOTALL)
    if fenced:
        text = fenced.group(1).strip()
    if text.startswith("{"):
        try:
            data = json.loads(text)
            title, body = str(data.get("title", "")).strip(), str(data.get("body", "")).strip()
            return ModelDraft(title=title or f"Borrador: {purpose}", body=body) if body else None
        except (json.JSONDecodeError, AttributeError):
            pass  # not valid JSON: treat it as text
    lines = text.splitlines()
    title = f"Borrador: {purpose}"
    if lines:
        match = TITLE_LINE.match(lines[0].strip())
        if match:
            title, lines = match.group(2).strip(), lines[1:]
    body = "\n".join(lines).strip()
    return ModelDraft(title=title, body=body) if body else None


def _facts(db: Db, matter_id: str, request: DraftRequest) -> tuple[str, list[str]]:
    matter = matters.get_matter(db, matter_id)  # 404 "Matter not found" for unknown or foreign matters
    client = clients.get_client(db, matter.client_id)
    lines = [
        f"Expediente: {matter.reference} · {matter.title} (área {matter.area}, estado {matter.status})",
        f"Cliente: {client.full_name}" + (f", NIF/CIF {client.tax_id}" if client.tax_id else "")
        + (f", domicilio {client.address}" if client.address else ""),
        f"Juzgado: {matter.court or '[JUZGADO]'}",
        f"Procedimiento / autos: {matter.case_number or '[NÚMERO DE AUTOS]'}",
        f"Parte contraria: {matter.opposing_party or '[PARTE CONTRARIA]'}",
    ]
    if matter.description:
        lines.append(f"Descripción del asunto: {matter.description}")

    if request.deadline_id:
        try:
            deadline = deadlines.get_deadline(db, request.deadline_id)
        except NotFound:
            raise NotFound("Deadline not found") from None
        if deadline.matter_id != matter.id:
            raise NotFound("Deadline not found")
        lines.append(f"Plazo relacionado: {deadline.title}, vence el {spanish_date(deadline.due_on)}")

    pending = deadlines.list_deadlines(db, matter_id=matter.id, status="pending", limit=10)
    if pending:
        lines.append("Plazos pendientes del expediente:")
        lines += [f"- {d.title}: vence el {spanish_date(d.due_on)}" for d in pending]

    if request.document_id:
        try:
            document = documents.get_document(db, request.document_id)
        except NotFound:
            raise NotFound("Document not found") from None
        if document.matter_id not in (None, matter.id) or document.client_id != matter.client_id:
            raise NotFound("Document not found")
        lines.append(f"Documento de referencia (prevalece sobre la descripción): {document.name}")
        lines += _reading_facts(document.ai_reading)
    else:
        read = [d for d in documents.list_documents(db, matter_id=matter.id, limit=5) if d.ai_reading]
        if read:
            lines.append("Documentos del expediente (prevalecen sobre la descripción):")
            lines += [f"- {d.name}: {(d.ai_reading or {}).get('summary', '')}" for d in read]

    return "\n".join(lines), lines


def _reading_facts(reading: dict | None) -> list[str]:
    """The stored AI reading of a document, as plain facts for the prompt."""
    if not reading:
        return ["  (sin lectura con IA: usa solo su nombre)"]
    facts = []
    if reading.get("document_type"):
        facts.append(f"  Tipo: {reading['document_type']}")
    if reading.get("summary"):
        facts.append(f"  Resumen: {reading['summary']}")
    for key_date in reading.get("key_dates") or []:
        facts.append(f"  Fecha: {spanish_date(key_date.get('date'))} — {key_date.get('description')}")
    deadline = reading.get("deadline")
    if deadline:
        units = {"business_days": "días hábiles", "months": "meses", "years": "años"}
        facts.append(
            f"  Plazo que concede: {deadline.get('title')}, {deadline.get('amount')} "
            f"{units.get(deadline.get('unit'), deadline.get('unit'))} desde el {spanish_date(deadline.get('notified_on'))}"
        )
    return facts


def _verify_citations(boe: BoeClient, body: str) -> tuple[list[LegalReference], list[str]]:
    citations: list[LegalReference] = []
    warnings: list[str] = []
    for citation in legal_sources.find_citations(body):
        reference = LegalReference(law=citation.law, article=citation.article, label=citation.label, url=citation.url)
        try:
            legal_sources.get_article(boe, citation.law, citation.article)
            citations.append(reference)
        except ArticleNotFound:
            warnings.append(f"El borrador cita «{citation.label}», que no existe en el BOE: revísalo.")
        except SourceUnavailable:
            citations.append(reference)
            warnings.append(f"No se pudo verificar «{citation.label}» en el BOE: compruébalo antes de presentar.")
    return citations, warnings


def draft(db: Db, llm: LLM, boe: BoeClient, matter_id: str, request: DraftRequest) -> Draft:
    facts, _ = _facts(db, matter_id, request)
    system = f"{COMMON}\n\n{KIND_INSTRUCTIONS[request.kind]}"
    if "monitorio" in f"{facts} {request.purpose}".lower():
        system += f"\n\n{MONITORIO_RULE}"
        # The trial type is decided here, from the amount written in the facts, never by the model.
        amount = claimed_amount(facts)
        trial = trial_after_opposition(amount)
        facts += "\nTras la oposición, el asunto continúa por " + (
            f"{trial} (cuantía {format_euros(amount)})" if trial else "[JUICIO QUE CORRESPONDA]"
        )
    user = f"Finalidad: {request.purpose}\n\nDatos del expediente:\n{facts}"
    try:
        raw = llm.complete_text(system, user, max_tokens=2500)
    except LLMError as error:
        logger.warning("AI drafting failed for matter %s: %s", matter_id, str(error)[:300])
        raise DraftingFailed("AI drafting failed") from None
    result = parse_draft(raw, request.purpose)
    if result is None:
        logger.warning("AI drafting failed for matter %s: empty draft (%d chars)", matter_id, len(raw))
        raise DraftingFailed("AI drafting failed")

    citations, warnings = _verify_citations(boe, result.body)
    return Draft(kind=request.kind, title=result.title, body=result.body, citations=citations, warnings=warnings)
