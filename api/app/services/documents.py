"""Documents filed on a client or on one of its matters.

Upload flow: (1) ask for an upload ticket, (2) the browser uploads straight to Storage,
(3) register the document. Registration reads size and type from Storage itself and
only accepts paths inside the caller's firm folder.
"""

import re
import unicodedata
import uuid

from app.db import Db
from app.errors import Conflict, DomainError, NotFound
from app.schemas import Document, DocumentRegister, UploadTicket, UploadTicketRequest
from app.services.clients import get_client
from app.services.matters import get_matter
from app.storage import BUCKET, Storage

DOWNLOAD_URL_SECONDS = 300

SELECT = """
    select d.id::text, d.client_id::text, c.full_name as client_name, d.matter_id::text,
           m.reference as matter_reference, m.title as matter_title, d.name, d.storage_path,
           d.mime_type, d.size_bytes, d.ai_reading, d.created_at
    from public.documents d
    join public.clients c on c.id = d.client_id
    left join public.matters m on m.id = d.matter_id
"""


class InvalidInput(DomainError):
    status_code = 422


def safe_file_name(name: str) -> str:
    ascii_name = unicodedata.normalize("NFKD", name).encode("ascii", "ignore").decode()
    cleaned = re.sub(r"[^A-Za-z0-9._-]+", "_", ascii_name).strip("._") or "documento"
    return cleaned[:120]


def _check_location(db: Db, client_id: str, matter_id: str | None) -> None:
    get_client(db, client_id)
    if matter_id is not None and get_matter(db, matter_id).client_id != client_id:
        raise NotFound("Matter not found")


def create_upload_ticket(db: Db, storage: Storage, data: UploadTicketRequest) -> UploadTicket:
    _check_location(db, data.client_id, data.matter_id)
    path = f"{db.firm_id}/{uuid.uuid4()}/{safe_file_name(data.file_name)}"
    url = storage.create_upload_url(path, db.user.access_token)
    return UploadTicket(storage_path=path, upload_url=url)


def register_document(db: Db, data: DocumentRegister) -> Document:
    match = re.fullmatch(rf"{re.escape(db.firm_id)}/([0-9a-f-]{{36}})/[^/]+", data.storage_path)
    if match is None:
        raise InvalidInput("Invalid storage path")
    _check_location(db, data.client_id, data.matter_id)

    stored = db.conn.execute(
        "select metadata from storage.objects where bucket_id = %s and name = %s", (BUCKET, data.storage_path)
    ).fetchone()
    if stored is None:
        raise Conflict("File has not been uploaded")
    metadata = stored["metadata"] or {}

    db.conn.execute(
        """
        insert into public.documents
          (id, firm_id, client_id, matter_id, name, storage_path, mime_type, size_bytes, uploaded_by)
        values (%s, %s, %s, %s, %s, %s, %s, %s, %s)
        """,
        (
            match.group(1), db.firm_id, data.client_id, data.matter_id, data.name, data.storage_path,
            metadata.get("mimetype", "application/octet-stream"), int(metadata.get("size", 1)), db.user.id,
        ),
    )
    return get_document(db, match.group(1))


def get_document(db: Db, document_id: str) -> Document:
    row = db.conn.execute(SELECT + " where d.id::text = %s", (document_id,)).fetchone()
    if row is None:
        raise NotFound("Document not found")
    return Document(**row)


def list_documents(
    db: Db, query: str = "", client_id: str | None = None, matter_id: str | None = None, limit: int = 100
) -> list[Document]:
    rows = db.conn.execute(
        SELECT
        + """
        where (%(client_id)s::text is null or d.client_id::text = %(client_id)s)
          and (%(matter_id)s::text is null or d.matter_id::text = %(matter_id)s)
          and (%(q)s = '%%%%' or unaccent(d.name) ilike unaccent(%(q)s))
        order by d.created_at desc
        limit %(limit)s
        """,
        {"q": f"%{query.strip()}%", "client_id": client_id, "matter_id": matter_id, "limit": limit},
    ).fetchall()
    return [Document(**row) for row in rows]


def download_url(db: Db, storage: Storage, document_id: str) -> str:
    document = get_document(db, document_id)
    return storage.create_download_url(document.storage_path, db.user.access_token, DOWNLOAD_URL_SECONDS)
