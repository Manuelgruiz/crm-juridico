"""Matter assistant: an LLM tool loop over the same services the REST API uses.

- Read tools run immediately, under the caller's RLS context, and are logged.
- Write tools never run from the model: they become proposals in agent_actions that the
  lawyer confirms or rejects. Each decision is a new row pointing at its proposal; a
  unique index makes every proposal decidable once.
- Dates are computed by the calculator tool and law is quoted from the BOE tool.
"""

import json
import re
from datetime import date, timedelta
from typing import Any, Callable

from psycopg import errors
from pydantic import BaseModel, Field, ValidationError

from app.db import Db
from app.errors import Conflict, DomainError, NotFound
from app.llm import LLM, LLMError
from app.schemas import (
    AgentAction,
    AgentChatRequest,
    AgentChatResponse,
    AgentTraceStep,
    DeadlineCalculationRequest,
    DeadlineCreate,
    DeadlineKind,
    DeadlineStatus,
    DeadlineUpdate,
    MatterStatus,
    MatterUpdate,
    NonBlank,
)
from app.services import clients, deadlines, documents, legal_sources, matters
from app.services.deadlines_calc import calculate_deadline
from app.services.legal_sources import BoeClient

MAX_STEPS = 6
MAX_TOOL_RESULT_CHARS = 6000
GAVE_UP = "No he podido completar la petición en los pasos permitidos. Prueba a concretarla un poco más."


class AssistantFailed(DomainError):
    status_code = 502


# Tool arguments ----------------------------------------------------------------


class Args(BaseModel):
    model_config = {"extra": "forbid"}


class SearchArgs(Args):
    query: str = ""


class SearchMattersArgs(Args):
    query: str = ""
    status: MatterStatus | None = None


class MatterArgs(Args):
    matter_id: str


class ListDeadlinesArgs(Args):
    matter_id: str | None = None
    within_days: int | None = Field(default=None, ge=0, le=365, description="Vencen en los próximos N días")
    until: date | None = None
    status: DeadlineStatus | None = "pending"

    def last_day(self) -> date | None:
        # The window is computed here, never by the model.
        if self.within_days is not None:
            return date.today() + timedelta(days=self.within_days)
        return self.until


class LegalArticleArgs(Args):
    law: str
    article: str


class CreateDeadlineArgs(Args):
    matter_id: str
    title: NonBlank
    due_on: date
    kind: DeadlineKind = "procedural"
    notified_on: date | None = None
    business_days: int | None = None


class DeadlineArgs(Args):
    deadline_id: str


class MatterStatusArgs(Args):
    matter_id: str
    status: MatterStatus


def _schema(model: type[BaseModel]) -> dict:
    schema = model.model_json_schema()
    schema.pop("title", None)
    for prop in schema.get("properties", {}).values():
        prop.pop("title", None)
    return schema


TOOL_DOCS: dict[str, tuple[type[Args], str]] = {
    "search_clients": (SearchArgs, "Busca clientes por nombre, NIF, email o teléfono."),
    "search_matters": (SearchMattersArgs, "Busca expedientes por título, cliente, referencia o nº de autos."),
    "get_matter": (MatterArgs, "Ficha de un expediente con sus plazos pendientes y sus documentos (con resumen IA)."),
    "list_deadlines": (
        ListDeadlinesArgs,
        "Lista plazos, tareas y señalamientos ordenados por vencimiento. Para 'próximos N días' usa within_days.",
    ),
    "calculate_deadline": (
        DeadlineCalculationRequest,
        "Calcula un plazo procesal (días hábiles, meses o años). Úsala SIEMPRE para fechas de vencimiento.",
    ),
    "get_legal_article": (
        LegalArticleArgs,
        "Texto oficial vigente de un artículo desde el BOE. law: LEC, LECRIM, ET, LRJS, CC, CP, LPAC, LJCA, "
        "LOEX o LOPJ; article: número, p. ej. 130 o 135bis.",
    ),
    "create_deadline": (CreateDeadlineArgs, "PROPONE crear un plazo o tarea. Requiere confirmación del abogado."),
    "mark_deadline_done": (DeadlineArgs, "PROPONE marcar un plazo como hecho. Requiere confirmación del abogado."),
    "update_matter_status": (
        MatterStatusArgs,
        "PROPONE cambiar el estado de un expediente (open, on_hold, closed). Requiere confirmación.",
    ),
}
WRITE_TOOLS = {"create_deadline", "mark_deadline_done", "update_matter_status"}

TOOLS = [
    {"type": "function", "function": {"name": name, "description": doc, "parameters": _schema(model)}}
    for name, (model, doc) in TOOL_DOCS.items()
]


# Matter resolution -------------------------------------------------------------

MATTER_REFERENCE = re.compile(r"^\d{4}/\d{1,6}$")
MATTER_NOT_FOUND = "Matter not found. Usa search_matters para encontrar el expediente y reintenta con su referencia."


def _resolve_matter(db: Db, value: str):
    """Models naturally use the visible reference (2026/0001); accept it as well as the id."""
    value = value.strip()
    try:
        if MATTER_REFERENCE.match(value):
            row = db.conn.execute("select id::text from public.matters where reference = %s", (value,)).fetchone()
            if row is None:
                raise NotFound(MATTER_NOT_FOUND)
            value = row["id"]
        return matters.get_matter(db, value)
    except NotFound:
        raise NotFound(MATTER_NOT_FOUND) from None


# Read tools --------------------------------------------------------------------


def _get_matter(db: Db, args: MatterArgs) -> dict:
    matter = _resolve_matter(db, args.matter_id)
    docs = documents.list_documents(db, matter_id=matter.id)
    return {
        "matter": matter.model_dump(mode="json"),
        "pending_deadlines": [
            d.model_dump(mode="json", include={"id", "title", "kind", "due_on"})
            for d in deadlines.list_deadlines(db, matter_id=matter.id, status="pending")
        ],
        "documents": [
            {"id": d.id, "name": d.name, "ai_summary": (d.ai_reading or {}).get("summary")} for d in docs
        ],
    }


def _list_deadlines(db: Db, args: ListDeadlinesArgs) -> dict:
    # An explicit window and total leave the model nothing to re-filter.
    matter_id = _resolve_matter(db, args.matter_id).id if args.matter_id else None
    items = deadlines.list_deadlines(db, matter_id, args.status, args.last_day(), 50)
    return {
        "desde": date.today().isoformat() if args.within_days is not None else None,
        "hasta_incluido": args.last_day().isoformat() if args.last_day() else None,
        "total": len(items),
        "items": [
            d.model_dump(mode="json", include={"id", "title", "kind", "due_on", "status", "matter_reference",
                                                "matter_title", "client_name"})
            for d in items
        ],
    }


def _calculate(args: DeadlineCalculationRequest) -> dict:
    result = calculate_deadline(**args.model_dump())
    from app.routers.deadlines import CALCULATION_SOURCES

    return {
        "due_on": result.due_on.isoformat(),
        "grace_until": result.grace_until.isoformat(),
        "rules_applied": result.rules_applied,
        "sources": [s.model_dump() for s in CALCULATION_SOURCES],
    }


def _legal_article(boe: BoeClient, args: LegalArticleArgs) -> dict:
    law, article = legal_sources.get_article(boe, args.law, args.article)
    return {
        "law": law.code,
        "title": article.title,
        "text": article.text,
        "in_force_since": article.in_force_since,
        "url": legal_sources.article_url(law, args.article.lower()),
    }


def _run_read(db: Db, boe: BoeClient, name: str, args: Any) -> Any:
    readers: dict[str, Callable[[], Any]] = {
        "search_clients": lambda: [c.model_dump(mode="json") for c in clients.search_clients(db, args.query, 20)],
        "search_matters": lambda: [
            m.model_dump(mode="json") for m in matters.search_matters(db, args.query, status=args.status, limit=20)
        ],
        "get_matter": lambda: _get_matter(db, args),
        "list_deadlines": lambda: _list_deadlines(db, args),
        "calculate_deadline": lambda: _calculate(args),
        "get_legal_article": lambda: _legal_article(boe, args),
    }
    return readers[name]()


# Proposals ---------------------------------------------------------------------

ACTION_COLUMNS = (
    "id::text, tool, arguments, status, summary, matter_id::text, proposal_id::text, result, created_at, "
    "user_id::text, "
    # Who acted, as named in the firm's member list (RLS keeps it within the firm).
    "(select nullif(fm.full_name, '') from public.firm_members fm "
    " where fm.firm_id = agent_actions.firm_id and fm.user_id = agent_actions.user_id) as user_name"
)


def _action(db: Db, row: dict) -> AgentAction:
    # auth.users is not readable under RLS, so the email fallback is only known for the caller.
    if row["user_name"] is None and row["user_id"] == db.user.id:
        row = {**row, "user_name": db.user.email}
    return AgentAction(**row)


def _describe_proposal(db: Db, name: str, args: Any) -> tuple[str, str | None]:
    """Validates that the target exists (under RLS) and returns (summary, matter_id).

    A matter reference in the arguments is replaced by the matter id, so the stored
    proposal can be executed later without the model.
    """
    if name == "mark_deadline_done":
        deadline = deadlines.get_deadline(db, args.deadline_id)
        return f"Marcar como hecho «{deadline.title}» ({deadline.matter_reference})", deadline.matter_id
    matter = _resolve_matter(db, args.matter_id)
    args.matter_id = matter.id
    if name == "create_deadline":
        return f"Crear «{args.title}» con vencimiento {args.due_on:%d/%m/%Y} en {matter.reference}", matter.id
    return f"Cambiar el estado de {matter.reference} a «{args.status}»", matter.id


def _log(db: Db, tool: str, arguments: dict, status: str, summary: str = "", matter_id: str | None = None,
         proposal_id: str | None = None, result: Any = None) -> AgentAction:
    row = db.conn.execute(
        f"""
        insert into public.agent_actions (firm_id, user_id, matter_id, tool, arguments, status, summary,
                                          proposal_id, result)
        values (%s, %s, %s, %s, %s, %s, %s, %s, %s)
        returning {ACTION_COLUMNS}
        """,
        (db.firm_id, db.user.id, matter_id, tool, json.dumps(arguments, default=str), status, summary,
         proposal_id, json.dumps(result, default=str) if result is not None else None),
    ).fetchone()
    return _action(db, row)


def list_actions(db: Db, matter_id: str | None = None, limit: int = 100) -> list[AgentAction]:
    rows = db.conn.execute(
        f"""
        select {ACTION_COLUMNS} from public.agent_actions
        where %(matter_id)s::text is null or matter_id::text = %(matter_id)s
        order by created_at desc limit %(limit)s
        """,
        {"matter_id": matter_id, "limit": limit},
    ).fetchall()
    return [_action(db, row) for row in rows]


def _get_open_proposal(db: Db, action_id: str) -> AgentAction:
    row = db.conn.execute(
        f"select {ACTION_COLUMNS} from public.agent_actions where id::text = %s and status = 'proposed'",
        (action_id,),
    ).fetchone()
    if row is None:
        raise NotFound("Action not found")
    decided = db.conn.execute(
        "select 1 from public.agent_actions where proposal_id::text = %s", (action_id,)
    ).fetchone()
    if decided:
        raise Conflict("Action already decided")
    return _action(db, row)


def _record_decision(db: Db, proposal: AgentAction, status: str, result: Any = None) -> AgentAction:
    try:
        with db.conn.transaction():
            return _log(db, proposal.tool, proposal.arguments, status, proposal.summary, proposal.matter_id,
                        proposal.id, result)
    except errors.UniqueViolation:
        raise Conflict("Action already decided") from None


def confirm_action(db: Db, action_id: str) -> AgentAction:
    proposal = _get_open_proposal(db, action_id)
    args = TOOL_DOCS[proposal.tool][0].model_validate(proposal.arguments)
    if proposal.tool == "create_deadline":
        result = deadlines.create_deadline(db, DeadlineCreate(**args.model_dump()))
    elif proposal.tool == "mark_deadline_done":
        result = deadlines.update_deadline(db, args.deadline_id, DeadlineUpdate(status="done"))
    else:
        result = matters.update_matter(db, args.matter_id, MatterUpdate(status=args.status))
    # If two confirmations race, the unique index rejects the second and its write rolls back.
    return _record_decision(db, proposal, "executed", result.model_dump(mode="json"))


def reject_action(db: Db, action_id: str) -> AgentAction:
    return _record_decision(db, _get_open_proposal(db, action_id), "rejected")


# Conversation loop -------------------------------------------------------------

SYSTEM_PROMPT = """Eres el asistente de un despacho de abogados español dentro de su CRM.
Hoy es {today}.
Reglas:
- Responde en español, breve y claro, para un abogado.
- Usa las herramientas para consultar datos; no inventes clientes, expedientes, fechas ni artículos.
- El resultado de una herramienta es la fuente de verdad: muéstralo completo, sin quitar ni añadir
  elementos ni volver a filtrar fechas por tu cuenta (si dice total = 5, muestra los 5).
- No muestres identificadores internos (UUID) al abogado; usa referencias, títulos y nombres.
- No muestres JSON ni bloques de código: responde en texto, listas o tablas.
- En matter_id puedes usar la referencia del expediente (p. ej. 2026/0001). Si una herramienta
  devuelve un error, corrige los datos y vuelve a intentarlo antes de responder.
- Nunca calcules fechas tú: usa calculate_deadline.
- Cuando cites una ley, usa get_legal_article y da el enlace oficial del BOE.
- Para crear o cambiar algo usa las herramientas de propuesta: NO se ejecutan hasta que el abogado las
  confirma en pantalla. Dilo así ("te lo dejo preparado para que lo confirmes").
{context}"""


def _system_prompt(db: Db, matter_id: str | None) -> str:
    context = ""
    if matter_id:
        matter = matters.get_matter(db, matter_id)
        context = (
            f"Contexto: el abogado está viendo el expediente {matter.reference} «{matter.title}» "
            f"(matter_id {matter.id}) del cliente {matter.client_name}."
        )
    return SYSTEM_PROMPT.format(today=date.today().isoformat(), context=context)


def _run_tool(db: Db, boe: BoeClient, name: str, raw_arguments: str) -> tuple[Any, AgentAction | None, bool]:
    """Returns (result for the model, proposal if any, ok)."""
    if name not in TOOL_DOCS:
        return {"error": f"Unknown tool: {name}"}, None, False
    try:
        arguments = json.loads(raw_arguments or "{}")
        args = TOOL_DOCS[name][0].model_validate(arguments)
    except (json.JSONDecodeError, ValidationError) as error:
        return {"error": f"Invalid arguments: {str(error)[:300]}"}, None, False

    try:
        with db.conn.transaction():  # a failed tool must not abort the whole request
            if name in WRITE_TOOLS:
                summary, matter_id = _describe_proposal(db, name, args)
                proposal = _log(db, name, args.model_dump(mode="json"), "proposed", summary, matter_id)
                message = f"Propuesta {proposal.id} registrada y pendiente de confirmación del abogado: {summary}."
                return {"status": "pending_confirmation", "message": message}, proposal, True
            result = _run_read(db, boe, name, args)
            count = len(result) if isinstance(result, list) else result.get("total") if isinstance(result, dict) else None
            _log(db, name, args.model_dump(mode="json"), "executed", result={"count": count})
            return result, None, True
    except DomainError as error:
        return {"error": error.detail}, None, False


def _tool_call_dict(call: Any) -> dict:
    return {"id": call.id, "type": "function",
            "function": {"name": call.function.name, "arguments": call.function.arguments}}


def chat(db: Db, llm: LLM, boe: BoeClient, request: AgentChatRequest) -> AgentChatResponse:
    conversation: list[dict[str, Any]] = [{"role": "system", "content": _system_prompt(db, request.matter_id)}]
    conversation += [m.model_dump() for m in request.messages]
    proposals: list[AgentAction] = []
    trace: list[AgentTraceStep] = []

    for _ in range(MAX_STEPS):
        try:
            message = llm.chat(conversation, TOOLS, max_tokens=1500)
        except LLMError:
            raise AssistantFailed("AI assistant failed") from None
        if not message.tool_calls:
            return AgentChatResponse(reply=message.content or "", proposals=proposals, trace=trace)

        conversation.append({"role": "assistant", "content": message.content or "",
                             "tool_calls": [_tool_call_dict(c) for c in message.tool_calls]})
        for call in message.tool_calls:
            result, proposal, ok = _run_tool(db, boe, call.function.name, call.function.arguments)
            if proposal:
                proposals.append(proposal)
            trace.append(AgentTraceStep(tool=call.function.name, arguments=call.function.arguments, ok=ok))
            content = json.dumps(result, ensure_ascii=False, default=str)[:MAX_TOOL_RESULT_CHARS]
            conversation.append({"role": "tool", "tool_call_id": call.id, "content": content})

    return AgentChatResponse(reply=GAVE_UP, proposals=proposals, trace=trace)
