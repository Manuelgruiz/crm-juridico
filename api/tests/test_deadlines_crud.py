from tests.conftest import USER_A, USER_B, count_rows


def make_matter(client, title="Despido"):
    owner = client.post("/api/clients", json={"full_name": "María García"})
    if owner.status_code == 409:
        raise AssertionError(owner.text)
    matter = client.post("/api/matters", json={"client_id": owner.json()["id"], "title": title})
    assert matter.status_code == 201, matter.text
    return matter.json()


def test_create_and_list_deadlines_in_due_order(api):
    a = api(USER_A)
    matter = make_matter(a)

    later = a.post(
        "/api/deadlines",
        json={"matter_id": matter["id"], "title": "Recurso de suplicación", "due_on": "2027-03-10",
              "notified_on": "2027-02-01", "business_days": 10},
    )
    sooner = a.post(
        "/api/deadlines",
        json={"matter_id": matter["id"], "title": "Llamar al cliente", "kind": "task", "due_on": "2027-02-15"},
    )
    assert later.status_code == 201, later.text
    assert sooner.status_code == 201

    body = later.json()
    assert body["kind"] == "procedural"
    assert body["status"] == "pending"
    assert body["matter_reference"] == matter["reference"]
    assert body["client_name"] == "María García"

    listed = a.get("/api/deadlines").json()
    assert [d["title"] for d in listed] == ["Llamar al cliente", "Recurso de suplicación"]
    assert [d["title"] for d in a.get("/api/deadlines", params={"until": "2027-02-28"}).json()] == [
        "Llamar al cliente"
    ]
    assert len(a.get("/api/deadlines", params={"matter_id": matter["id"]}).json()) == 2


def test_mark_deadline_done_hides_it_from_pending(api):
    a = api(USER_A)
    matter = make_matter(a)
    created = a.post(
        "/api/deadlines", json={"matter_id": matter["id"], "title": "Contestar demanda", "due_on": "2027-02-15"}
    ).json()

    done = a.patch(f"/api/deadlines/{created['id']}", json={"status": "done"})
    assert done.status_code == 200
    assert done.json()["status"] == "done"
    assert a.get("/api/deadlines", params={"status": "pending"}).json() == []
    assert len(a.get("/api/deadlines", params={"status": "done"}).json()) == 1


def test_deadline_for_unknown_matter_is_rejected(api, seeded_db):
    response = api(USER_A).post(
        "/api/deadlines",
        json={"matter_id": "00000000-0000-0000-0000-000000000000", "title": "X", "due_on": "2027-02-15"},
    )
    assert response.status_code == 404
    assert response.json() == {"detail": "Matter not found"}
    assert count_rows(seeded_db, "deadlines") == 0


def test_deadlines_are_isolated_between_firms(api, seeded_db):
    a = api(USER_A)
    matter = make_matter(a)
    created = a.post(
        "/api/deadlines", json={"matter_id": matter["id"], "title": "Vista", "kind": "hearing", "due_on": "2027-02-15"}
    ).json()

    b = api(USER_B)
    assert b.get("/api/deadlines").json() == []
    assert b.patch(f"/api/deadlines/{created['id']}", json={"status": "done"}).status_code == 404
    assert b.post(
        "/api/deadlines", json={"matter_id": matter["id"], "title": "Cruce", "due_on": "2027-02-15"}
    ).status_code == 404
    assert count_rows(seeded_db, "deadlines") == 1


def test_invalid_deadline_input_is_rejected(api, seeded_db):
    a = api(USER_A)
    matter = make_matter(a)
    assert a.post("/api/deadlines", json={"matter_id": matter["id"], "title": " ", "due_on": "2027-02-15"}).status_code == 422
    assert a.post(
        "/api/deadlines", json={"matter_id": matter["id"], "title": "X", "due_on": "2027-02-15", "kind": "otro"}
    ).status_code == 422
    assert count_rows(seeded_db, "deadlines") == 0
