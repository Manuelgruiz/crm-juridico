from datetime import date

from tests.conftest import USER_A, USER_B, USER_NO_FIRM, count_rows

YEAR = date.today().year


def create_client(client, **fields):
    body = {"full_name": "María García López", "tax_id": "12345678Z", "email": "maria@example.com", **fields}
    response = client.post("/api/clients", json=body)
    assert response.status_code == 201, response.text
    return response.json()


# Clients ---------------------------------------------------------------------


def test_create_client_returns_the_stored_card(api):
    a = api(USER_A)
    created = create_client(a, phone="600111222")

    assert created["full_name"] == "María García López"
    assert created["tax_id"] == "12345678Z"
    assert created["kind"] == "person"
    assert created["phone"] == "600111222"
    assert a.get(f"/api/clients/{created['id']}").json()["client"] == created


def test_client_name_is_required(api, seeded_db):
    response = api(USER_A).post("/api/clients", json={"full_name": "   "})
    assert response.status_code == 422
    assert count_rows(seeded_db, "clients") == 0


def test_duplicate_tax_id_in_the_same_firm_is_rejected(api, seeded_db):
    a = api(USER_A)
    create_client(a)
    response = a.post("/api/clients", json={"full_name": "Otra persona", "tax_id": "12345678z"})
    assert response.status_code == 409
    assert response.json() == {"detail": "A client with this tax ID already exists"}
    assert count_rows(seeded_db, "clients") == 1


def test_search_is_accent_and_case_insensitive_and_covers_tax_id(api):
    a = api(USER_A)
    maria = create_client(a)
    create_client(a, full_name="Construcciones Pérez SL", kind="company", tax_id="B11111111", email=None)

    def names(query):
        return [c["full_name"] for c in a.get("/api/clients", params={"q": query}).json()]

    assert names("garcia") == ["María García López"]
    assert names("PEREZ") == ["Construcciones Pérez SL"]
    assert names("12345678") == [maria["full_name"]]
    assert sorted(names("")) == ["Construcciones Pérez SL", "María García López"]


def test_update_client(api):
    a = api(USER_A)
    created = create_client(a)
    response = a.patch(f"/api/clients/{created['id']}", json={"phone": "955000000", "notes": "Prefiere email"})
    assert response.status_code == 200
    assert response.json()["phone"] == "955000000"
    assert response.json()["notes"] == "Prefiere email"
    assert response.json()["full_name"] == created["full_name"]


def test_unknown_client_is_not_found(api):
    response = api(USER_A).get("/api/clients/00000000-0000-0000-0000-000000000000")
    assert response.status_code == 404
    assert response.json() == {"detail": "Client not found"}


def test_firms_cannot_see_or_edit_each_other(api, seeded_db):
    created = create_client(api(USER_A))
    b = api(USER_B)

    assert b.get("/api/clients").json() == []
    assert b.get(f"/api/clients/{created['id']}").status_code == 404
    assert b.patch(f"/api/clients/{created['id']}", json={"notes": "x"}).status_code == 404
    assert b.post("/api/matters", json={"client_id": created["id"], "title": "Cruce"}).status_code == 404
    assert count_rows(seeded_db, "matters") == 0


def test_user_without_firm_is_forbidden(api):
    response = api(USER_NO_FIRM).get("/api/clients")
    assert response.status_code == 403
    assert response.json() == {"detail": "User is not a member of any firm"}


# Matters ---------------------------------------------------------------------


def test_matters_get_sequential_references_per_year(api):
    a = api(USER_A)
    client = create_client(a)

    first = a.post("/api/matters", json={"client_id": client["id"], "title": "Despido improcedente", "area": "laboral"})
    second = a.post("/api/matters", json={"client_id": client["id"], "title": "Reclamación de cantidad"})

    assert first.status_code == 201, first.text
    assert first.json()["reference"] == f"{YEAR}/0001"
    assert first.json()["status"] == "open"
    assert first.json()["client_name"] == "María García López"
    assert second.json()["reference"] == f"{YEAR}/0002"


def test_client_detail_lists_its_matters(api):
    a = api(USER_A)
    client = create_client(a)
    other = create_client(a, full_name="Juan Ruiz", tax_id="87654321X")
    a.post("/api/matters", json={"client_id": client["id"], "title": "Divorcio", "area": "familia"})
    a.post("/api/matters", json={"client_id": other["id"], "title": "Herencia"})

    detail = a.get(f"/api/clients/{client['id']}").json()
    assert [m["title"] for m in detail["matters"]] == ["Divorcio"]


def test_list_and_search_matters(api):
    a = api(USER_A)
    client = create_client(a)
    a.post("/api/matters", json={"client_id": client["id"], "title": "Desahucio por impago", "area": "civil"})
    a.post("/api/matters", json={"client_id": client["id"], "title": "Despido", "area": "laboral"})

    def titles(**params):
        return sorted(m["title"] for m in a.get("/api/matters", params=params).json())

    assert titles() == ["Desahucio por impago", "Despido"]
    assert titles(q="desahucio") == ["Desahucio por impago"]
    assert titles(q="garcia") == ["Desahucio por impago", "Despido"]  # by client name
    assert titles(q=f"{YEAR}/0002") == ["Despido"]
    assert titles(client_id=client["id"], status="closed") == []


def test_update_matter_status_and_reject_unknown_status(api, seeded_db):
    a = api(USER_A)
    client = create_client(a)
    matter = a.post("/api/matters", json={"client_id": client["id"], "title": "Despido"}).json()

    closed = a.patch(f"/api/matters/{matter['id']}", json={"status": "closed", "court": "Juzgado de lo Social nº 3"})
    assert closed.status_code == 200
    assert closed.json()["status"] == "closed"
    assert closed.json()["court"] == "Juzgado de lo Social nº 3"

    invalid = a.patch(f"/api/matters/{matter['id']}", json={"status": "archivado"})
    assert invalid.status_code == 422
    assert a.get(f"/api/matters/{matter['id']}").json()["status"] == "closed"


def test_matter_for_unknown_client_is_rejected(api, seeded_db):
    response = api(USER_A).post(
        "/api/matters", json={"client_id": "00000000-0000-0000-0000-000000000000", "title": "X"}
    )
    assert response.status_code == 404
    assert response.json() == {"detail": "Client not found"}
    assert count_rows(seeded_db, "matters") == 0
