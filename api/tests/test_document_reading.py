import pytest

from app.llm import LLMError, get_llm
from app.main import app
from scripts.seed_documents import make_pdf
from tests.conftest import USER_B
from tests.test_documents import FakeStorage, simulate_upload

TRASLADO = make_pdf(
    "JUZGADO DE PRIMERA INSTANCIA Nº 12 DE SEVILLA",
    ["Se da traslado a la parte actora para que en el plazo de DIEZ DÍAS impugne la oposición,",
     "conforme al art. 818.2 de la LEC.",
     "Notificado mediante LexNET el 08/03/2027."],
)

GOOD_READING = {
    "document_type": "Diligencia de ordenación",
    "summary": "Traslado de la oposición al monitorio para impugnarla en diez días.",
    "parties": ["Construcciones Guadalquivir SL", "Promociones Aljarafe SL"],
    "key_dates": [{"date": "2027-03-08", "description": "Notificación por LexNET"}],
    "deadline": {"has_deadline": True, "title": "Impugnar la oposición al monitorio", "notified_on": "2027-03-08",
                 "amount": 10, "unit": "business_days"},
}


class FakeLLM:
    def __init__(self, reply):
        self.reply = reply
        self.prompts: list[str] = []

    def complete_json(self, system: str, user: str, **kwargs) -> dict:
        self.prompts.append(user)
        if isinstance(self.reply, Exception):
            raise self.reply
        return self.reply


class StorageWithFiles(FakeStorage):
    def __init__(self, content: bytes):
        super().__init__()
        self.content = content

    def download(self, path: str, access_token: str) -> bytes:
        return self.content


@pytest.fixture
def setup(api, seeded_db):
    from tests.conftest import USER_A

    a = api(USER_A)
    client = a.post("/api/clients", json={"full_name": "Construcciones Guadalquivir SL", "kind": "company"}).json()
    matter = a.post("/api/matters", json={"client_id": client["id"], "title": "Monitorio"}).json()

    def install(llm_reply, content=TRASLADO, mime="application/pdf"):
        storage = StorageWithFiles(content)
        llm = FakeLLM(llm_reply)
        from app.storage import get_storage

        app.dependency_overrides[get_storage] = lambda: storage
        app.dependency_overrides[get_llm] = lambda: llm
        ticket = a.post(
            "/api/documents/uploads",
            json={"client_id": client["id"], "matter_id": matter["id"], "file_name": "traslado.pdf",
                  "mime_type": "application/pdf", "size_bytes": len(content)},
        ).json()
        simulate_upload(seeded_db, ticket["storage_path"], len(content), mime)
        document = a.post(
            "/api/documents",
            json={"storage_path": ticket["storage_path"], "client_id": client["id"],
                  "matter_id": matter["id"], "name": "traslado.pdf"},
        ).json()
        return document, llm

    return a, install


def test_reading_extracts_data_and_the_deadline_is_computed_by_code(setup):
    a, install = setup
    document, llm = install(GOOD_READING)

    response = a.post(f"/api/documents/{document['id']}/read")
    assert response.status_code == 200, response.text
    body = response.json()

    assert "DIEZ DÍAS" in llm.prompts[0]  # the model saw the extracted text
    assert body["reading"]["summary"] == GOOD_READING["summary"]
    assert body["reading"]["parties"] == GOOD_READING["parties"]
    # 10 business days from Mon 8 Mar 2027 -> Mon 22 Mar 2027, computed by the calculator
    assert body["proposed_deadline"]["due_on"] == "2027-03-22"
    assert body["proposed_deadline"]["matter_id"] == document["matter_id"]
    assert body["proposed_deadline"]["title"] == "Impugnar la oposición al monitorio"

    stored = a.get(f"/api/documents/{document['id']}").json()
    assert stored["ai_reading"]["summary"] == GOOD_READING["summary"]
    # nothing is saved as a deadline until the lawyer confirms it
    assert a.get("/api/deadlines").json() == []


def test_unparseable_key_dates_are_dropped_not_fatal(setup):
    a, install = setup
    reply = {**GOOD_READING, "key_dates": [{"date": "", "description": "el día de hoy"},
                                          {"date": "2027-03-08", "description": "Notificación"}]}
    document, _ = install(reply)
    response = a.post(f"/api/documents/{document['id']}/read")
    assert response.status_code == 200, response.text
    assert response.json()["reading"]["key_dates"] == [{"date": "2027-03-08", "description": "Notificación"}]


def test_dates_are_detected_by_code_and_given_to_the_model(setup):
    a, install = setup
    document, llm = install(GOOD_READING)
    a.post(f"/api/documents/{document['id']}/read")
    assert '- 2027-03-08 (en: "Notificado mediante LexNET el 08/03/2027.")' in llm.prompts[0]


def test_deadline_from_a_date_not_in_the_document_is_not_proposed(setup):
    a, install = setup
    invented = {**GOOD_READING, "deadline": {**GOOD_READING["deadline"], "notified_on": "2027-04-01"}}
    document, _ = install(invented)
    body = a.post(f"/api/documents/{document['id']}/read").json()
    assert body["reading"]["deadline"]["notified_on"] == "2027-04-01"
    assert body["proposed_deadline"] is None


def test_reading_returns_the_official_sources_cited_in_the_document(setup):
    a, install = setup
    document, _ = install(GOOD_READING)
    body = a.post(f"/api/documents/{document['id']}/read").json()
    assert body["citations"] == [{
        "law": "LEC", "article": "818", "label": "art. 818.2 de la LEC",
        "url": "https://www.boe.es/buscar/act.php?id=BOE-A-2000-323#a818",
    }]
    assert a.get(f"/api/documents/{document['id']}").json()["ai_reading"]["citations"][0]["article"] == "818"


def test_reading_without_deadline_proposes_none(setup):
    a, install = setup
    document, _ = install({**GOOD_READING, "deadline": {"has_deadline": False, "title": "", "notified_on": "",
                                                        "amount": 0, "unit": "business_days"}})
    body = a.post(f"/api/documents/{document['id']}/read").json()
    assert body["proposed_deadline"] is None


@pytest.mark.parametrize(
    "bad_reply",
    [
        LLMError("connection refused"),
        {"summary": "falta todo lo demás"},
        {**GOOD_READING, "deadline": {**GOOD_READING["deadline"], "notified_on": "8 de marzo"}},
        {**GOOD_READING, "deadline": {**GOOD_READING["deadline"], "unit": "weeks"}},
    ],
    ids=["provider-down", "missing-fields", "invalid-date", "invalid-unit"],
)
def test_failed_reading_reports_502_and_stores_nothing(setup, bad_reply):
    a, install = setup
    document, _ = install(bad_reply)
    response = a.post(f"/api/documents/{document['id']}/read")
    assert response.status_code == 502
    assert response.json() == {"detail": "AI reading failed"}
    assert a.get(f"/api/documents/{document['id']}").json()["ai_reading"] is None


def test_images_cannot_be_read_yet(setup):
    a, install = setup
    document, llm = install(GOOD_READING, content=b"\x89PNG fake", mime="image/png")
    response = a.post(f"/api/documents/{document['id']}/read")
    assert response.status_code == 422
    assert response.json() == {"detail": "Unsupported file type for reading"}
    assert llm.prompts == []


def test_reading_is_isolated_between_firms(setup, api):
    _, install = setup
    document, llm = install(GOOD_READING)
    response = api(USER_B).post(f"/api/documents/{document['id']}/read")
    assert response.status_code == 404
    assert llm.prompts == []
