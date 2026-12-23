import json

import psycopg
import pytest

from app.main import app
from app.storage import get_storage
from tests.conftest import FIRM_A, USER_A, USER_B, count_rows


class FakeStorage:
    def __init__(self):
        self.uploads: list[str] = []
        self.downloads: list[str] = []

    def create_upload_url(self, path: str, access_token: str) -> str:
        self.uploads.append(path)
        return f"https://storage.test/upload/{path}"

    def create_download_url(self, path: str, access_token: str, expires_in: int) -> str:
        self.downloads.append(path)
        return f"https://storage.test/download/{path}?expires={expires_in}"


@pytest.fixture
def storage(api):
    fake = FakeStorage()
    app.dependency_overrides[get_storage] = lambda: fake
    return fake


def simulate_upload(db_url: str, path: str, size: int = 2048, mimetype: str = "application/pdf"):
    with psycopg.connect(db_url, autocommit=True) as conn:
        conn.execute(
            "insert into storage.objects (bucket_id, name, metadata) values ('documents', %s, %s)",
            (path, json.dumps({"size": size, "mimetype": mimetype})),
        )


@pytest.fixture
def case(api):
    a = api(USER_A)
    client = a.post("/api/clients", json={"full_name": "María García"}).json()
    matter = a.post("/api/matters", json={"client_id": client["id"], "title": "Despido"}).json()
    return a, client, matter


def upload(a, db_url, client_id, name="Demanda de despido.pdf", matter_id=None, size=2048):
    ticket = a.post(
        "/api/documents/uploads",
        json={"client_id": client_id, "matter_id": matter_id, "file_name": name,
              "mime_type": "application/pdf", "size_bytes": size},
    )
    assert ticket.status_code == 201, ticket.text
    simulate_upload(db_url, ticket.json()["storage_path"], size)
    registered = a.post(
        "/api/documents",
        json={"storage_path": ticket.json()["storage_path"], "client_id": client_id,
              "matter_id": matter_id, "name": name},
    )
    assert registered.status_code == 201, registered.text
    return registered.json()


def test_upload_ticket_points_inside_the_firm_folder(case, storage):
    a, client, matter = case
    response = a.post(
        "/api/documents/uploads",
        json={"client_id": client["id"], "matter_id": matter["id"], "file_name": "Demanda (v2).pdf",
              "mime_type": "application/pdf", "size_bytes": 1000},
    )
    assert response.status_code == 201
    body = response.json()
    assert body["storage_path"].startswith(f"{FIRM_A}/")
    assert body["storage_path"].endswith("/Demanda_v2_.pdf")
    assert body["upload_url"] == f"https://storage.test/upload/{body['storage_path']}"
    assert storage.uploads == [body["storage_path"]]


@pytest.mark.parametrize(
    ("mime_type", "size_bytes"),
    [("application/x-msdownload", 1000), ("application/pdf", 20 * 1024 * 1024 + 1), ("application/pdf", 0)],
    ids=["executable", "too-big", "empty"],
)
def test_upload_ticket_rejects_bad_files(case, storage, mime_type, size_bytes):
    a, client, _ = case
    response = a.post(
        "/api/documents/uploads",
        json={"client_id": client["id"], "file_name": "x", "mime_type": mime_type, "size_bytes": size_bytes},
    )
    assert response.status_code == 422
    assert storage.uploads == []


def test_upload_ticket_requires_matter_of_that_client(case, storage):
    a, client, _ = case
    other = a.post("/api/clients", json={"full_name": "Juan Ruiz"}).json()
    other_matter = a.post("/api/matters", json={"client_id": other["id"], "title": "Herencia"}).json()
    response = a.post(
        "/api/documents/uploads",
        json={"client_id": client["id"], "matter_id": other_matter["id"], "file_name": "x.pdf",
              "mime_type": "application/pdf", "size_bytes": 10},
    )
    assert response.status_code == 404
    assert response.json() == {"detail": "Matter not found"}
    assert storage.uploads == []


def test_register_requires_the_file_to_exist_in_storage(case, storage, seeded_db):
    a, client, _ = case
    ticket = a.post(
        "/api/documents/uploads",
        json={"client_id": client["id"], "file_name": "dni.pdf", "mime_type": "application/pdf", "size_bytes": 10},
    ).json()
    response = a.post(
        "/api/documents", json={"storage_path": ticket["storage_path"], "client_id": client["id"], "name": "dni.pdf"}
    )
    assert response.status_code == 409
    assert response.json() == {"detail": "File has not been uploaded"}
    assert count_rows(seeded_db, "documents") == 0


def test_register_rejects_paths_outside_the_firm(case, storage, seeded_db):
    a, client, _ = case
    response = a.post(
        "/api/documents",
        json={"storage_path": "bbbbbbbb-1111-0000-0000-000000000000/00000000-0000-0000-0000-000000000001/x.pdf",
              "client_id": client["id"], "name": "x.pdf"},
    )
    assert response.status_code == 422
    assert response.json() == {"detail": "Invalid storage path"}
    assert count_rows(seeded_db, "documents") == 0


def test_registered_documents_are_found_by_client_matter_and_name(case, storage, seeded_db):
    a, client, matter = case
    on_matter = upload(a, seeded_db, client["id"], "Demanda de despido.pdf", matter["id"], size=4096)
    upload(a, seeded_db, client["id"], "DNI María.pdf")

    assert on_matter["size_bytes"] == 4096  # taken from storage, not from the client
    assert on_matter["mime_type"] == "application/pdf"
    assert on_matter["matter_reference"] == matter["reference"]

    def names(**params):
        return sorted(d["name"] for d in a.get("/api/documents", params=params).json())

    assert names(client_id=client["id"]) == ["DNI María.pdf", "Demanda de despido.pdf"]
    assert names(matter_id=matter["id"]) == ["Demanda de despido.pdf"]
    assert names(q="maria") == ["DNI María.pdf"]


def test_open_document_returns_short_lived_signed_url(case, storage, seeded_db):
    a, client, _ = case
    document = upload(a, seeded_db, client["id"])
    response = a.get(f"/api/documents/{document['id']}/url")
    assert response.status_code == 200
    assert response.json() == {"url": f"https://storage.test/download/{document['storage_path']}?expires=300"}


def test_documents_are_isolated_between_firms(case, storage, seeded_db, api):
    a, client, _ = case
    document = upload(a, seeded_db, client["id"])
    b = api(USER_B)
    assert b.get("/api/documents").json() == []
    assert b.get(f"/api/documents/{document['id']}/url").status_code == 404
    assert storage.downloads == []
