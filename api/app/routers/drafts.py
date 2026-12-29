from typing import Annotated

from fastapi import APIRouter, Depends

from app.db import DbDep
from app.llm import LLMDep
from app.schemas import Draft, DraftRequest
from app.services import drafting
from app.services.legal_sources import BoeClient, get_boe_client

router = APIRouter(prefix="/api/matters")


@router.post("/{matter_id}/drafts", response_model=Draft)
def create_draft(
    db: DbDep,
    llm: LLMDep,
    boe: Annotated[BoeClient, Depends(get_boe_client)],
    matter_id: str,
    body: DraftRequest,
):
    """A draft writing or email built from the matter's data. Nothing is stored."""
    return drafting.draft(db, llm, boe, matter_id, body)
