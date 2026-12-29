"""AI reading of a document: summary, parties, key dates and the procedural deadline it grants.

The model only extracts facts (notification date, amount, unit). The due date is computed
by the deterministic calculator, and the proposed deadline is not saved until the lawyer
confirms it through POST /api/deadlines.
"""

import io
import json
import logging
import re
from datetime import date

import pypdf
from pydantic import BaseModel, ValidationError, field_validator

from app.db import Db
from app.errors import DomainError
from app.llm import LLM, LLMError
from app.schemas import DeadlineUnit, LegalReference
from app.services.deadlines_calc import calculate_deadline
from app.services.documents import get_document
from app.services.legal_sources import find_citations
from app.storage import Storage

MAX_TEXT_CHARS = 12_000  # ~3k tokens: fits a free tier's per-minute budget

logger = logging.getLogger(__name__)

SYSTEM_PROMPT = """Eres un asistente jurídico de un despacho de abogados español.
Responde SOLO con un objeto JSON válido, sin texto adicional, con estas claves:
{"document_type": str, "summary": str (2-3 frases para el abogado), "parties": [str],
 "key_dates": [{"date": "YYYY-MM-DD", "description": str}],
 "deadline": {"has_deadline": bool, "title": str, "notified_on": "YYYY-MM-DD" o "", "amount": int,
              "unit": "business_days" | "months" | "years"}}
Usa como fechas SOLO las de la lista FECHAS DETECTADAS (ya están en formato YYYY-MM-DD).
Si el documento concede un plazo procesal a nuestro cliente (p. ej. "en el plazo de DIEZ DÍAS"):
has_deadline = true, amount = 10, unit = business_days, notified_on = la fecha de notificación de la lista
y un título breve de la actuación. Si no hay plazo: has_deadline = false.
NO calcules la fecha de vencimiento: la calcula el programa. No inventes datos."""

DATE_PATTERN = re.compile(r"\b(\d{1,2})/(\d{1,2})/(\d{4})\b")


def detect_dates(text: str) -> list[tuple[date, str]]:
    """Dates written as dd/mm/yyyy, normalised by code (small models misconvert them)."""
    found: list[tuple[date, str]] = []
    for line in text.splitlines():
        for day, month, year in DATE_PATTERN.findall(line):
            try:
                found.append((date(int(year), int(month), int(day)), line.strip()[:160]))
            except ValueError:
                continue
    return found


def build_prompt(name: str, text: str, dates: list[tuple[date, str]]) -> str:
    listed = "\n".join(f'- {d.isoformat()} (en: "{line}")' for d, line in dates) or "(ninguna)"
    return f"FECHAS DETECTADAS:\n{listed}\n\nDOCUMENTO ({name}):\n{text[:MAX_TEXT_CHARS]}"


class KeyDate(BaseModel):
    date: date
    description: str


class ExtractedDeadline(BaseModel):
    title: str
    notified_on: date
    amount: int
    unit: DeadlineUnit


class DocumentReading(BaseModel):
    document_type: str
    summary: str
    parties: list[str]
    key_dates: list[KeyDate]
    deadline: ExtractedDeadline | None

    @field_validator("deadline", mode="before")
    @classmethod
    def flat_deadline(cls, value: object) -> object:
        if isinstance(value, dict) and "has_deadline" in value:
            if not value["has_deadline"]:
                return None
            return {k: v for k, v in value.items() if k != "has_deadline"}
        return value

    @field_validator("key_dates", mode="before")
    @classmethod
    def drop_unparseable_dates(cls, value: object) -> object:
        # Key dates are informational: one the model could not resolve ("el día de hoy")
        # is dropped instead of discarding the whole reading. The deadline stays strict.
        if not isinstance(value, list):
            return value
        kept = []
        for item in value:
            try:
                kept.append(KeyDate.model_validate(item))
            except ValidationError:
                continue
        return kept


class ProposedDeadline(BaseModel):
    matter_id: str
    title: str
    kind: str = "procedural"
    due_on: date
    grace_until: date
    notified_on: date
    business_days: int | None
    source_document_id: str
    rules_applied: list[str]


class ReadingResult(BaseModel):
    reading: DocumentReading
    proposed_deadline: ProposedDeadline | None
    citations: list[LegalReference]  # detected by code, linked to the official BOE text


class UnreadableDocument(DomainError):
    status_code = 422


class ReadingFailed(DomainError):
    status_code = 502


def extract_text(content: bytes, mime_type: str) -> str:
    if mime_type == "application/pdf":
        try:
            reader = pypdf.PdfReader(io.BytesIO(content))
            return "\n".join(page.extract_text() or "" for page in reader.pages)
        except pypdf.errors.PdfReadError:
            raise UnreadableDocument("Document has no extractable text") from None
    if mime_type == "text/plain":
        return content.decode("utf-8", errors="replace")
    raise UnreadableDocument("Unsupported file type for reading")


def read_document(db: Db, storage: Storage, llm: LLM, document_id: str) -> ReadingResult:
    document = get_document(db, document_id)
    if document.mime_type not in ("application/pdf", "text/plain"):
        raise UnreadableDocument("Unsupported file type for reading")

    text = extract_text(storage.download(document.storage_path, db.user.access_token), document.mime_type)
    if not text.strip():
        raise UnreadableDocument("Document has no extractable text")

    dates = detect_dates(text)
    try:
        raw = llm.complete_json(SYSTEM_PROMPT, build_prompt(document.name, text, dates), max_tokens=1500)
        reading = DocumentReading.model_validate(raw)
    except (LLMError, ValidationError) as error:
        # Log the failure kind only; never the document text.
        logger.warning("AI reading failed for document %s: %s", document.id, str(error)[:500])
        raise ReadingFailed("AI reading failed") from None

    proposed = None
    detected = {d for d, _ in dates}
    # Only dates that really appear in the document can start a deadline.
    if reading.deadline and reading.deadline.amount > 0 and reading.deadline.notified_on in detected \
            and document.matter_id:
        extracted = reading.deadline
        calculation = calculate_deadline(extracted.notified_on, extracted.amount, extracted.unit)
        proposed = ProposedDeadline(
            matter_id=document.matter_id,
            title=extracted.title,
            due_on=calculation.due_on,
            grace_until=calculation.grace_until,
            notified_on=extracted.notified_on,
            business_days=extracted.amount if extracted.unit == "business_days" else None,
            source_document_id=document.id,
            rules_applied=calculation.rules_applied,
        )

    citations = [
        LegalReference(law=c.law, article=c.article, label=c.label, url=c.url) for c in find_citations(text)
    ]
    stored = {**reading.model_dump(mode="json"), "citations": [c.model_dump() for c in citations]}
    db.conn.execute(
        "update public.documents set ai_reading = %s where id::text = %s", (json.dumps(stored), document.id)
    )
    return ReadingResult(reading=reading, proposed_deadline=proposed, citations=citations)
