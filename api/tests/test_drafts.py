import pytest

from app.llm import LLMError, get_llm
from app.main import app
from app.services.legal_sources import ArticleNotFound, SourceUnavailable, clear_cache, get_boe_client
from tests.conftest import USER_A, USER_B, count_rows
from tests.test_legal_sources import TWO_VERSIONS

DRAFT = {
    "title": "Escrito de impugnación de la oposición",
    "body": "AL JUZGADO\n\nConforme al art. 818.2 de la LEC, impugnamos la oposición.\n\n[FIRMA]",
}


def as_text(reply):
    return f"TÍTULO: {reply['title']}\n\n{reply['body']}" if isinstance(reply, dict) else reply


class DraftLLM:
    def __init__(self, reply):
        self.reply, self.prompts, self.systems = reply, [], []

    def complete_text(self, system, user, **kwargs):
        self.systems.append(system)
        self.prompts.append(user)
        if isinstance(self.reply, Exception):
            raise self.reply
        return as_text(self.reply)


class SelectiveBoe:
    """Article 9999 does not exist; everything else does, unless the BOE is down."""

    def __init__(self, down=False):
        self.down, self.calls = down, []

    def fetch_block(self, boe_id, block):
        self.calls.append(block)
        if self.down:
            raise SourceUnavailable("Official source unavailable")
        if block == "a9999":
            raise ArticleNotFound("Article not found")
        return TWO_VERSIONS


@pytest.fixture
def case(api):
    clear_cache()
    a = api(USER_A)
    client = a.post("/api/clients", json={"full_name": "Construcciones Guadalquivir SL", "kind": "company",
                                          "tax_id": "B11111111"}).json()
    matter = a.post("/api/matters", json={
        "client_id": client["id"], "title": "Reclamación de cantidad", "area": "civil",
        "court": "Juzgado de Primera Instancia nº 12 de Sevilla", "case_number": "1033/2026",
        "opposing_party": "Promociones Aljarafe SL",
    }).json()
    deadline = a.post("/api/deadlines", json={"matter_id": matter["id"], "title": "Impugnar la oposición",
                                              "due_on": "2027-01-04"}).json()

    def draft(body, reply=DRAFT, boe=None, as_client=a, matter_id=None):
        llm = DraftLLM(reply)
        app.dependency_overrides[get_llm] = lambda: llm
        app.dependency_overrides[get_boe_client] = lambda: boe or SelectiveBoe()
        response = as_client.post(f"/api/matters/{matter_id or matter['id']}/drafts", json=body)
        return response, llm

    return a, client, matter, deadline, draft


def test_draft_uses_the_matter_data_and_returns_the_model_text(case):
    _, client, matter, deadline, draft = case
    response, llm = draft({"kind": "escrito", "purpose": "Impugnar la oposición al monitorio",
                           "deadline_id": deadline["id"]})
    assert response.status_code == 200, response.text
    body = response.json()
    assert body["kind"] == "escrito"
    assert body["title"] == DRAFT["title"]
    assert body["body"] == DRAFT["body"]

    prompt = llm.prompts[0]
    for fact in (matter["reference"], "Juzgado de Primera Instancia nº 12 de Sevilla", "1033/2026",
                 "Promociones Aljarafe SL", client["full_name"], "B11111111",
                 "Impugnar la oposición al monitorio", "Impugnar la oposición", "4 de enero de 2027"):
        assert fact in prompt, fact
    assert "[FIRMA]" in llm.systems[0]


def test_each_kind_gets_its_own_instructions(case):
    *_, draft = case
    _, escrito = draft({"kind": "escrito", "purpose": "Solicitar la suspensión de la vista"})
    _, cliente = draft({"kind": "correo_cliente", "purpose": "Informar del estado del asunto"})
    _, contraria = draft({"kind": "correo_contraria", "purpose": "Proponer un acuerdo de pago"})
    assert len({escrito.systems[0], cliente.systems[0], contraria.systems[0]}) == 3


def test_citations_are_verified_against_the_boe(case):
    *_, draft = case
    reply = {"title": "Escrito", "body": "Según el art. 818.2 de la LEC y el art. 9999 de la LEC..."}
    response, _ = draft({"kind": "escrito", "purpose": "Impugnar la oposición"}, reply=reply)
    body = response.json()
    assert [(c["law"], c["article"]) for c in body["citations"]] == [("LEC", "818")]
    assert body["citations"][0]["url"] == "https://www.boe.es/buscar/act.php?id=BOE-A-2000-323#a818"
    assert any("9999" in w and "no existe" in w for w in body["warnings"])


def test_citations_are_kept_with_a_warning_when_the_boe_is_down(case):
    *_, draft = case
    response, _ = draft({"kind": "escrito", "purpose": "Impugnar la oposición"}, boe=SelectiveBoe(down=True))
    body = response.json()
    assert [(c["law"], c["article"]) for c in body["citations"]] == [("LEC", "818")]
    assert any("no se pudo verificar" in w.lower() for w in body["warnings"])


def test_a_document_of_the_matter_is_used_as_context(case, seeded_db):
    import json

    import psycopg

    a, client, matter, _, draft = case
    with psycopg.connect(seeded_db, autocommit=True) as conn:
        conn.execute(
            "insert into public.documents (id, firm_id, client_id, matter_id, name, storage_path, mime_type, "
            "size_bytes, ai_reading) values ('dddddddd-0000-0000-0000-000000000001', %s, %s, %s, 'traslado.pdf', "
            "'x/dddddddd-0000-0000-0000-000000000001/traslado.pdf', 'application/pdf', 10, %s)",
            ("aaaaaaaa-1111-0000-0000-000000000000", client["id"], matter["id"],
             json.dumps({"summary": "Traslado de la oposición para impugnarla en diez días."})),
        )
    response, llm = draft({"kind": "escrito", "purpose": "Impugnar",
                           "document_id": "dddddddd-0000-0000-0000-000000000001"})
    assert response.status_code == 200
    assert "traslado.pdf" in llm.prompts[0]
    assert "impugnarla en diez días" in llm.prompts[0]


def test_deadline_of_another_matter_is_rejected(case):
    a, client, _, _, draft = case
    other = a.post("/api/matters", json={"client_id": client["id"], "title": "Otro"}).json()
    foreign = a.post("/api/deadlines", json={"matter_id": other["id"], "title": "X", "due_on": "2027-01-04"}).json()
    response, llm = draft({"kind": "escrito", "purpose": "Impugnar", "deadline_id": foreign["id"]})
    assert response.status_code == 404
    assert response.json() == {"detail": "Deadline not found"}
    assert llm.prompts == []


def test_unknown_document_is_rejected(case):
    *_, draft = case
    response, llm = draft({"kind": "escrito", "purpose": "Impugnar",
                           "document_id": "00000000-0000-0000-0000-000000000000"})
    assert response.status_code == 404
    assert response.json() == {"detail": "Document not found"}
    assert llm.prompts == []


def test_other_firms_cannot_draft_on_a_matter(case, api):
    *_, draft = case
    response, llm = draft({"kind": "escrito", "purpose": "Impugnar"}, as_client=api(USER_B))
    assert response.status_code == 404
    assert response.json() == {"detail": "Matter not found"}
    assert llm.prompts == []


@pytest.mark.parametrize(
    "body",
    [
        {"kind": "escrito", "purpose": "ab"},
        {"kind": "escrito", "purpose": "x" * 501},
        {"kind": "demanda", "purpose": "Impugnar la oposición"},
        {"kind": "escrito"},
        {"kind": "escrito", "purpose": "Impugnar", "extra": 1},
    ],
    ids=["purpose-too-short", "purpose-too-long", "unknown-kind", "missing-purpose", "extra-field"],
)
def test_invalid_requests_are_rejected(case, body):
    *_, draft = case
    response, llm = draft(body)
    assert response.status_code == 422
    assert llm.prompts == []


@pytest.mark.parametrize(
    "reply",
    [LLMError("down"), "TÍTULO: Sin cuerpo", "   "],
    ids=["provider-down", "missing-body", "empty"],
)
def test_failed_drafting_is_a_502_and_stores_nothing(case, seeded_db, reply):
    *_, draft = case
    before = (count_rows(seeded_db, "documents"), count_rows(seeded_db, "deadlines"))
    response, _ = draft({"kind": "escrito", "purpose": "Impugnar la oposición"}, reply=reply)
    assert response.status_code == 502
    assert response.json() == {"detail": "AI drafting failed"}
    assert (count_rows(seeded_db, "documents"), count_rows(seeded_db, "deadlines")) == before


def test_no_provider_is_a_503(api):
    a = api(USER_A)
    client = a.post("/api/clients", json={"full_name": "Cliente"}).json()
    matter = a.post("/api/matters", json={"client_id": client["id"], "title": "Asunto"}).json()
    response = a.post(f"/api/matters/{matter['id']}/drafts", json={"kind": "escrito", "purpose": "Impugnar"})
    assert response.status_code == 503
    assert response.json() == {"detail": "AI provider is not configured"}


def test_the_model_gets_facts_and_is_told_not_to_infer_procedural_events(case, seeded_db):
    import json

    import psycopg

    a, client, matter, deadline, draft = case
    reading = {
        "document_type": "Diligencia de ordenación",
        "summary": "Se da traslado de la oposición del deudor para impugnarla en diez días.",
        "key_dates": [{"date": "2026-12-15", "description": "Notificación por LexNET"}],
        "deadline": {"title": "Impugnar la oposición", "notified_on": "2026-12-15", "amount": 10,
                     "unit": "business_days"},
    }
    with psycopg.connect(seeded_db, autocommit=True) as conn:
        conn.execute(
            "insert into public.documents (id, firm_id, client_id, matter_id, name, storage_path, mime_type, "
            "size_bytes, ai_reading) values ('dddddddd-0000-0000-0000-000000000002', %s, %s, %s, 'traslado.pdf', "
            "'x/dddddddd-0000-0000-0000-000000000002/traslado.pdf', 'application/pdf', 10, %s)",
            ("aaaaaaaa-1111-0000-0000-000000000000", client["id"], matter["id"], json.dumps(reading)),
        )

    # Without a selected document: pending deadlines and the matter's document summaries are facts.
    _, llm = draft({"kind": "correo_cliente", "purpose": "Explicar al cliente en qué punto está su asunto"})
    prompt, system = llm.prompts[0], llm.systems[0]
    assert "Impugnar la oposición" in prompt and "4 de enero de 2027" in prompt  # pending deadline, in Spanish
    assert "2027-01-04" not in prompt
    assert "Se da traslado de la oposición del deudor" in prompt                  # document summary
    for rule in ("No deduzcas", "pagos", "vistas", "prevalece el documento"):
        assert rule in system, rule

    # With the document selected, its full reading is given.
    _, llm = draft({"kind": "escrito", "purpose": "Impugnar la oposición al monitorio",
                    "document_id": "dddddddd-0000-0000-0000-000000000002"})
    prompt = llm.prompts[0]
    for fact in ("Diligencia de ordenación", "15 de diciembre de 2026", "Notificación por LexNET", "10 días hábiles"):
        assert fact in prompt, fact


def test_monitorio_opposition_gets_the_right_procedural_request(case, api):
    a, client, matter, _, draft = case
    a.patch(f"/api/matters/{matter['id']}", json={
        "description": "Presentado procedimiento monitorio; la deudora se ha opuesto."})
    _, llm = draft({"kind": "escrito", "purpose": "Impugnar la oposición al monitorio"})
    system = llm.systems[0]
    for rule in ("art. 818", "Tras la oposición, el asunto continúa por", "costas"):
        assert rule in system, rule
    assert "No pidas la nulidad de la oposición" in system


def test_monitorio_rule_is_not_added_to_unrelated_matters(case):
    *_, draft = case
    _, llm = draft({"kind": "escrito", "purpose": "Solicitar la suspensión de la vista"})
    assert "art. 818" not in llm.systems[0]


def test_trial_type_is_given_as_a_fact_computed_by_code(case):
    a, _, matter, _, draft = case
    a.patch(f"/api/matters/{matter['id']}", json={
        "description": "Facturas pendientes por 48.300 € de la obra. Presentado procedimiento monitorio; "
                       "la deudora se ha opuesto."})
    _, llm = draft({"kind": "escrito", "purpose": "Impugnar la oposición al monitorio"})
    assert "Tras la oposición, el asunto continúa por juicio ordinario (cuantía 48.300 €)" in llm.prompts[0]
    assert "No compares cuantías" in llm.systems[0]
    assert "no lo atribuyas a ningún documento" in llm.systems[0]


def test_unknown_amount_leaves_a_placeholder(case):
    a, _, matter, _, draft = case
    a.patch(f"/api/matters/{matter['id']}", json={"description": "Procedimiento monitorio con oposición."})
    _, llm = draft({"kind": "escrito", "purpose": "Impugnar la oposición al monitorio"})
    assert "Tras la oposición, el asunto continúa por [JUICIO QUE CORRESPONDA]" in llm.prompts[0]
