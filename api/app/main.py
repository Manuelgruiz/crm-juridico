from typing import Annotated

from fastapi import Depends, FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from pydantic import BaseModel

from app.auth import CurrentUser, get_current_user
from app.config import get_settings
from app.errors import DomainError
from app.llm import AIRateLimited
from app.routers import agent, crm, deadlines, documents, drafts, legal_sources

app = FastAPI(title="CRM jurídico API", version="0.1.0")


@app.exception_handler(DomainError)
def domain_error(_: Request, error: DomainError) -> JSONResponse:
    if isinstance(error, AIRateLimited):
        return JSONResponse(
            status_code=429,
            content={"detail": error.detail, "retry_after": error.retry_after},
            headers={"Retry-After": str(error.retry_after)},
        )
    return JSONResponse(status_code=error.status_code, content={"detail": error.detail})


app.include_router(crm.router)
app.include_router(deadlines.router)
app.include_router(documents.router)
app.include_router(legal_sources.router)
app.include_router(agent.router)
app.include_router(drafts.router)

app.add_middleware(
    CORSMiddleware,
    allow_origins=get_settings().cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["Authorization", "Content-Type"],
)


class Health(BaseModel):
    status: str


class Me(BaseModel):
    id: str
    email: str | None


@app.get("/api/health", response_model=Health)
def health() -> Health:
    return Health(status="ok")


@app.get("/api/me", response_model=Me)
def me(user: Annotated[CurrentUser, Depends(get_current_user)]) -> Me:
    return Me(id=user.id, email=user.email)
