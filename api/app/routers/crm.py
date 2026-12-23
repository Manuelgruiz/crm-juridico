from fastapi import APIRouter, Query, status

from app.db import DbDep
from app.schemas import (
    Client,
    ClientCreate,
    ClientDetail,
    ClientUpdate,
    Matter,
    MatterCreate,
    MatterStatus,
    MatterUpdate,
)
from app.services import clients, matters

router = APIRouter(prefix="/api")


@router.get("/clients", response_model=list[Client])
def list_clients(db: DbDep, q: str = "", limit: int = Query(50, ge=1, le=200)):
    return clients.search_clients(db, q, limit)


@router.post("/clients", response_model=Client, status_code=status.HTTP_201_CREATED)
def create_client(db: DbDep, body: ClientCreate):
    return clients.create_client(db, body)


@router.get("/clients/{client_id}", response_model=ClientDetail)
def get_client(db: DbDep, client_id: str):
    return ClientDetail(
        client=clients.get_client(db, client_id),
        matters=matters.search_matters(db, client_id=client_id),
    )


@router.patch("/clients/{client_id}", response_model=Client)
def update_client(db: DbDep, client_id: str, body: ClientUpdate):
    return clients.update_client(db, client_id, body)


@router.get("/matters", response_model=list[Matter])
def list_matters(
    db: DbDep,
    q: str = "",
    client_id: str | None = None,
    status: MatterStatus | None = None,
    limit: int = Query(100, ge=1, le=200),
):
    return matters.search_matters(db, q, client_id, status, limit)


@router.post("/matters", response_model=Matter, status_code=status.HTTP_201_CREATED)
def create_matter(db: DbDep, body: MatterCreate):
    return matters.create_matter(db, body)


@router.get("/matters/{matter_id}", response_model=Matter)
def get_matter(db: DbDep, matter_id: str):
    return matters.get_matter(db, matter_id)


@router.patch("/matters/{matter_id}", response_model=Matter)
def update_matter(db: DbDep, matter_id: str, body: MatterUpdate):
    return matters.update_matter(db, matter_id, body)
