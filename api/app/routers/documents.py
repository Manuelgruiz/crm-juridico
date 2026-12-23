from fastapi import APIRouter, Query, status

from app.db import DbDep
from app.llm import LLMDep
from app.schemas import Document, DocumentRegister, SignedUrl, UploadTicket, UploadTicketRequest
from app.services import documents, reading
from app.storage import StorageDep

router = APIRouter(prefix="/api/documents")


@router.post("/uploads", response_model=UploadTicket, status_code=status.HTTP_201_CREATED)
def create_upload_ticket(db: DbDep, storage: StorageDep, body: UploadTicketRequest):
    return documents.create_upload_ticket(db, storage, body)


@router.post("", response_model=Document, status_code=status.HTTP_201_CREATED)
def register_document(db: DbDep, body: DocumentRegister):
    return documents.register_document(db, body)


@router.get("", response_model=list[Document])
def list_documents(
    db: DbDep,
    q: str = "",
    client_id: str | None = None,
    matter_id: str | None = None,
    limit: int = Query(100, ge=1, le=200),
):
    return documents.list_documents(db, q, client_id, matter_id, limit)


@router.get("/{document_id}", response_model=Document)
def get_document(db: DbDep, document_id: str):
    return documents.get_document(db, document_id)


@router.get("/{document_id}/url", response_model=SignedUrl)
def open_document(db: DbDep, storage: StorageDep, document_id: str):
    return SignedUrl(url=documents.download_url(db, storage, document_id))


@router.post("/{document_id}/read", response_model=reading.ReadingResult)
def read_document(db: DbDep, storage: StorageDep, llm: LLMDep, document_id: str):
    return reading.read_document(db, storage, llm, document_id)
