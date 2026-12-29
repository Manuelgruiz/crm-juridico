from datetime import date, datetime
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, StringConstraints

NonBlank = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=300)]
Optional = Annotated[str, StringConstraints(strip_whitespace=True, max_length=300)] | None

ClientKind = Literal["person", "company"]
MatterArea = Literal["civil", "laboral", "penal", "familia", "mercantil", "administrativo", "extranjeria", "otro"]
MatterStatus = Literal["open", "on_hold", "closed"]


class Strict(BaseModel):
    model_config = ConfigDict(extra="forbid")


# Clients ---------------------------------------------------------------------


class ClientCreate(Strict):
    full_name: NonBlank
    kind: ClientKind = "person"
    tax_id: Optional = None
    email: Optional = None
    phone: Optional = None
    address: Optional = None
    notes: str = ""


class ClientUpdate(Strict):
    full_name: NonBlank | None = None
    kind: ClientKind | None = None
    tax_id: Optional = None
    email: Optional = None
    phone: Optional = None
    address: Optional = None
    notes: str | None = None


class Client(BaseModel):
    id: str
    kind: ClientKind
    full_name: str
    tax_id: str | None
    email: str | None
    phone: str | None
    address: str | None
    notes: str
    created_at: datetime
    updated_at: datetime


# Matters ---------------------------------------------------------------------


class MatterCreate(Strict):
    client_id: str
    title: NonBlank
    area: MatterArea = "civil"
    court: Optional = None
    case_number: Optional = None
    opposing_party: Optional = None
    description: str = ""


class MatterUpdate(Strict):
    title: NonBlank | None = None
    area: MatterArea | None = None
    status: MatterStatus | None = None
    court: Optional = None
    case_number: Optional = None
    opposing_party: Optional = None
    description: str | None = None


class Matter(BaseModel):
    id: str
    client_id: str
    client_name: str
    reference: str
    title: str
    area: MatterArea
    status: MatterStatus
    court: str | None
    case_number: str | None
    opposing_party: str | None
    description: str
    opened_on: date
    updated_at: datetime


class ClientDetail(BaseModel):
    client: Client
    matters: list[Matter]


# Documents -------------------------------------------------------------------

MAX_UPLOAD_BYTES = 20 * 1024 * 1024
AllowedMime = Literal[
    "application/pdf",
    "application/msword",
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    "application/vnd.oasis.opendocument.text",
    "text/plain",
    "image/jpeg",
    "image/png",
    "image/webp",
]


class UploadTicketRequest(Strict):
    client_id: str
    matter_id: str | None = None
    file_name: NonBlank
    mime_type: AllowedMime
    size_bytes: int = Field(gt=0, le=MAX_UPLOAD_BYTES)


class UploadTicket(BaseModel):
    storage_path: str
    upload_url: str


class DocumentRegister(Strict):
    storage_path: str
    client_id: str
    matter_id: str | None = None
    name: NonBlank


class Document(BaseModel):
    id: str
    client_id: str
    client_name: str
    matter_id: str | None
    matter_reference: str | None
    matter_title: str | None
    name: str
    storage_path: str
    mime_type: str
    size_bytes: int
    ai_reading: dict | None
    created_at: datetime


class SignedUrl(BaseModel):
    url: str


# Deadlines -------------------------------------------------------------------


DeadlineUnit = Literal["business_days", "months", "years"]


class DeadlineCalculationRequest(Strict):
    notified_on: date
    amount: int = Field(gt=0, le=3650)
    unit: DeadlineUnit
    region: Literal["andalucia"] | None = None
    extra_holidays: list[date] = Field(default_factory=list, max_length=100)
    august_business: bool = False


class SkippedDay(BaseModel):
    date: date
    reason: str


class LegalReference(BaseModel):
    law: str
    article: str
    label: str
    url: str


class DeadlineCalculation(BaseModel):
    due_on: date
    grace_until: date
    skipped: list[SkippedDay]
    rules_applied: list[str]
    sources: list[LegalReference]


class LawInfo(BaseModel):
    code: str
    title: str
    boe_id: str


class LegalArticle(BaseModel):
    law: str
    law_title: str
    article: str
    title: str
    text: str
    in_force_since: str
    boe_id: str
    url: str


DeadlineKind = Literal["procedural", "task", "hearing"]
DeadlineStatus = Literal["pending", "done"]


class DeadlineCreate(Strict):
    matter_id: str
    title: NonBlank
    kind: DeadlineKind = "procedural"
    due_on: date
    notified_on: date | None = None
    business_days: int | None = Field(default=None, gt=0, le=3650)
    source_document_id: str | None = None


class DeadlineUpdate(Strict):
    title: NonBlank | None = None
    due_on: date | None = None
    status: DeadlineStatus | None = None


class Deadline(BaseModel):
    id: str
    matter_id: str
    matter_reference: str
    matter_title: str
    client_name: str
    kind: DeadlineKind
    title: str
    due_on: date
    notified_on: date | None
    business_days: int | None
    source_document_id: str | None
    status: DeadlineStatus
    created_at: datetime


# Agent -------------------------------------------------------------------------


class AgentMessage(Strict):
    role: Literal["user", "assistant"]
    content: Annotated[str, StringConstraints(min_length=1, max_length=4000)]


class AgentChatRequest(Strict):
    messages: list[AgentMessage] = Field(min_length=1, max_length=30)
    matter_id: str | None = None


class AgentAction(BaseModel):
    id: str
    tool: str
    arguments: dict
    status: Literal["proposed", "confirmed", "rejected", "executed", "failed"]
    summary: str
    matter_id: str | None
    proposal_id: str | None
    result: dict | None
    created_at: datetime
    user_id: str | None = None  # who proposed (the conversation's user) or decided
    user_name: str | None = None


class AgentTraceStep(BaseModel):
    tool: str
    arguments: str
    ok: bool


class AgentChatResponse(BaseModel):
    reply: str
    proposals: list[AgentAction]
    trace: list[AgentTraceStep]


# Drafts ------------------------------------------------------------------------


class DraftRequest(Strict):
    kind: Literal["escrito", "correo_cliente", "correo_contraria"]
    purpose: Annotated[str, StringConstraints(strip_whitespace=True, min_length=3, max_length=500)]
    deadline_id: str | None = None
    document_id: str | None = None


class Draft(BaseModel):
    kind: str
    title: str
    body: str
    citations: list[LegalReference]
    warnings: list[str]
