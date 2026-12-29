"""Drafts of legal writings and emails from a matter's data.

The model writes; the code supplies the facts (matter, client, court, deadline, document)
and verifies every cited article against the BOE. Nothing is stored: the lawyer edits the
draft and decides whether to save it.
"""

import logging

from pydantic import BaseModel, ValidationError, field_validator

from app.db import Db
from app.errors import DomainError, NotFound
from app.llm import LLM, LLMError
from app.schemas import Draft, DraftRequest, LegalReference
from app.services import clients, deadlines, documents, legal_sources, matters
from app.services.legal_sources import ArticleNotFound, BoeClient, SourceUnavailable

logger = logging.getLogger(__name__)

COMMON = """Eres un abogado español que redacta para un despacho. Escribe en español jurídico claro y correcto.
Reglas:
- Usa SOLO los datos del expediente que se te dan. No inventes hechos, fechas, importes ni nombres.
- Donde falte un dato, deja un hueco entre corchetes: [FIRMA], [NÚMERO DE COLEGIADO], [FECHA],
  [IMPORTE], [DOMICILIO]...
- No calcules fechas: usa solo las que aparecen en los datos.
- Cita artículos solo si son pertinentes, con la forma "art. N de la LEC" (o ET, LRJS, CC, CP...).
- Texto plano: párrafos separados por una línea en blanco; sin markdown.
Responde SOLO con un objeto JSON: {"title": str, "body": str}."""

KIND_INSTRUCTIONS = {
    "escrito": "Redacta un escrito procesal dirigido al juzgado indicado, con encabezamiento (AL JUZGADO…), "
    "identificación de la parte y del procedimiento, exposición (EXPONE), petición (SUPLICA) y lugar, "
    "fecha y firma con huecos.",
    "correo_cliente": "Redacta un correo electrónico al cliente: cercano y sin tecnicismos innecesarios, "
    "explicando la situación y los próximos pasos. Incluye un asunto como título.",
    "correo_contraria": "Redacta un correo electrónico formal y cortés a la parte contraria o su letrado, "
    "en nombre del despacho, sin reconocer hechos perjudiciales para el cliente. Incluye un asunto como título.",
}


class DraftingFailed(DomainError):
    status_code = 502


class ModelDraft(BaseModel):
    title: str
    body: str

    @field_validator("title", "body")
    @classmethod
    def not_blank(cls, value: str) -> str:
        if not value.strip():
            raise ValueError("empty")
        return value.strip()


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
        lines.append(f"Plazo relacionado: {deadline.title}, vence el {deadline.due_on.isoformat()}")

    if request.document_id:
        try:
            document = documents.get_document(db, request.document_id)
        except NotFound:
            raise NotFound("Document not found") from None
        if document.matter_id not in (None, matter.id) or document.client_id != matter.client_id:
            raise NotFound("Document not found")
        summary = (document.ai_reading or {}).get("summary")
        lines.append(f"Documento de referencia: {document.name}" + (f". Resumen: {summary}" if summary else ""))

    return "\n".join(lines), lines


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
    user = f"Finalidad: {request.purpose}\n\nDatos del expediente:\n{facts}"
    try:
        result = ModelDraft.model_validate(llm.complete_json(system, user))
    except (LLMError, ValidationError) as error:
        logger.warning("AI drafting failed for matter %s: %s", matter_id, str(error)[:300])
        raise DraftingFailed("AI drafting failed") from None

    citations, warnings = _verify_citations(boe, result.body)
    return Draft(kind=request.kind, title=result.title, body=result.body, citations=citations, warnings=warnings)
