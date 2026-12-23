from typing import Annotated

from fastapi import APIRouter, Depends, Path

from app.auth import CurrentUser, get_current_user
from app.schemas import LawInfo, LegalArticle
from app.services import legal_sources
from app.services.legal_sources import BoeClient, get_boe_client

router = APIRouter(prefix="/api/legal-sources", dependencies=[Depends(get_current_user)])


@router.get("", response_model=list[LawInfo])
def list_laws():
    return [LawInfo(code=law.code, title=law.title, boe_id=law.boe_id) for law in legal_sources.LAWS]


@router.get("/{law}/{article}", response_model=LegalArticle)
def get_article(
    law: str,
    article: Annotated[str, Path(pattern=r"^\d{1,4}(bis|ter|quater)?$")],
    boe: Annotated[BoeClient, Depends(get_boe_client)],
    _: Annotated[CurrentUser, Depends(get_current_user)],
):
    found, parsed = legal_sources.get_article(boe, law, article)
    return LegalArticle(
        law=found.code,
        law_title=found.title,
        article=article.lower(),
        title=parsed.title,
        text=parsed.text,
        in_force_since=parsed.in_force_since,
        boe_id=found.boe_id,
        url=legal_sources.article_url(found, article.lower()),
    )
