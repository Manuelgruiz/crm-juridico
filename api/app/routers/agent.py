from typing import Annotated

from fastapi import APIRouter, Depends, Query

from app.db import DbDep
from app.llm import LLMDep
from app.schemas import AgentAction, AgentChatRequest, AgentChatResponse
from app.services import agent
from app.services.legal_sources import BoeClient, get_boe_client

router = APIRouter(prefix="/api/agent")


@router.post("/chat", response_model=AgentChatResponse)
def chat(db: DbDep, llm: LLMDep, boe: Annotated[BoeClient, Depends(get_boe_client)], body: AgentChatRequest):
    return agent.chat(db, llm, boe, body)


@router.get("/actions", response_model=list[AgentAction])
def list_actions(db: DbDep, matter_id: str | None = None, limit: int = Query(100, ge=1, le=200)):
    return agent.list_actions(db, matter_id, limit)


@router.post("/actions/{action_id}/confirm", response_model=AgentAction)
def confirm(db: DbDep, action_id: str):
    return agent.confirm_action(db, action_id)


@router.post("/actions/{action_id}/reject", response_model=AgentAction)
def reject(db: DbDep, action_id: str):
    return agent.reject_action(db, action_id)
