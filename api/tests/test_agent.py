import json
from types import SimpleNamespace

import pytest

from app.llm import LLMError, get_llm
from app.main import app
from app.services.legal_sources import clear_cache, get_boe_client
from tests.conftest import USER_A, USER_B, count_rows
from tests.test_legal_sources import FakeBoe


def call(name, **arguments):
    return SimpleNamespace(id=f"call-{name}", function=SimpleNamespace(name=name, arguments=json.dumps(arguments)))


def say(text):
    return SimpleNamespace(content=text, tool_calls=None)


def use(*calls):
    return SimpleNamespace(content=None, tool_calls=list(calls))


class ScriptedLLM:
    """Replays model turns and records what the agent sent back."""

    def __init__(self, *turns):
        self.turns = list(turns)
        self.requests: list[list[dict]] = []
        self.tools: list[str] = []

    def complete_json(self, system, user, **kwargs):
        raise AssertionError("not used")

    def chat(self, messages, tools, **kwargs):
        self.requests.append(json.loads(json.dumps(messages, default=str)))
        self.tools = [t["function"]["name"] for t in tools]
        turn = self.turns.pop(0)
        if isinstance(turn, Exception):
            raise turn
        return turn

    def tool_results(self):
        return [m for m in self.requests[-1] if m["role"] == "tool"]


@pytest.fixture
def agent(api):
    clear_cache()
    a = api(USER_A)
    client = a.post("/api/clients", json={"full_name": "Carmen Navarro Ruiz"}).json()
    matter = a.post("/api/matters", json={"client_id": client["id"], "title": "Despido", "area": "laboral"}).json()
    app.dependency_overrides[get_boe_client] = lambda: FakeBoe()

    def run(*turns, message="Hola", matter_id=None, as_client=a):
        llm = ScriptedLLM(*turns)
        app.dependency_overrides[get_llm] = lambda: llm
        body = {"messages": [{"role": "user", "content": message}]}
        if matter_id:
            body["matter_id"] = matter_id
        return as_client.post("/api/agent/chat", json=body), llm

    return a, client, matter, run


def test_read_tools_run_automatically_and_are_traced(agent):
    a, client, matter, run = agent
    response, llm = run(use(call("search_clients", query="navarro")), say("Carmen Navarro es clienta."))
    assert response.status_code == 200, response.text
    body = response.json()
    assert body["reply"] == "Carmen Navarro es clienta."
    assert body["proposals"] == []
    assert [step["tool"] for step in body["trace"]] == ["search_clients"]
    assert "Carmen Navarro Ruiz" in llm.tool_results()[0]["content"]
    log = a.get("/api/agent/actions").json()
    assert [(e["tool"], e["status"]) for e in log] == [("search_clients", "executed")]


def test_agent_offers_every_tool(agent):
    _, _, _, run = agent
    _, llm = run(say("ok"))
    assert set(llm.tools) == {
        "search_clients", "search_matters", "get_matter", "list_deadlines", "calculate_deadline",
        "get_legal_article", "create_deadline", "mark_deadline_done", "update_matter_status",
    }


def test_matter_context_and_today_are_in_the_prompt(agent):
    _, _, matter, run = agent
    _, llm = run(say("ok"), matter_id=matter["id"])
    system = llm.requests[0][0]["content"]
    assert matter["id"] in system and matter["reference"] in system
    assert "Hoy es" in system


def test_dates_are_computed_by_the_calculator_tool(agent):
    _, _, _, run = agent
    _, llm = run(
        use(call("calculate_deadline", notified_on="2027-03-08", amount=10, unit="business_days")),
        say("Vence el 22 de marzo."),
    )
    result = json.loads(llm.tool_results()[0]["content"])
    assert result["due_on"] == "2027-03-22"
    assert result["sources"][0]["url"].startswith("https://www.boe.es/")


def test_legal_articles_come_from_the_official_source(agent):
    _, _, _, run = agent
    _, llm = run(use(call("get_legal_article", law="LEC", article="130")), say("Según el art. 130 LEC..."))
    result = json.loads(llm.tool_results()[0]["content"])
    assert result["url"] == "https://www.boe.es/buscar/act.php?id=BOE-A-2000-323#a130"
    assert "inhábiles" in result["text"]


def test_writes_are_only_proposed_until_the_lawyer_confirms(agent, seeded_db):
    a, client, matter, run = agent
    response, llm = run(
        use(call("create_deadline", matter_id=matter["id"], title="Presentar demanda", due_on="2027-02-01")),
        say("He preparado el plazo; confírmalo para guardarlo."),
    )
    body = response.json()
    [proposal] = body["proposals"]
    assert proposal["tool"] == "create_deadline"
    assert proposal["status"] == "proposed"
    assert "Presentar demanda" in proposal["summary"]
    assert "pendiente de confirmación" in llm.tool_results()[0]["content"]
    assert count_rows(seeded_db, "deadlines") == 0

    confirmed = a.post(f"/api/agent/actions/{proposal['id']}/confirm")
    assert confirmed.status_code == 200, confirmed.text
    assert confirmed.json()["status"] == "executed"
    [deadline] = a.get("/api/deadlines").json()
    assert deadline["title"] == "Presentar demanda"
    assert deadline["due_on"] == "2027-02-01"

    again = a.post(f"/api/agent/actions/{proposal['id']}/confirm")
    assert again.status_code == 409
    assert again.json() == {"detail": "Action already decided"}
    assert count_rows(seeded_db, "deadlines") == 1


def test_rejected_proposals_are_never_executed(agent, seeded_db):
    a, client, matter, run = agent
    response, _ = run(
        use(call("update_matter_status", matter_id=matter["id"], status="closed")), say("¿Lo cierro?")
    )
    proposal = response.json()["proposals"][0]
    rejected = a.post(f"/api/agent/actions/{proposal['id']}/reject")
    assert rejected.status_code == 200
    assert rejected.json()["status"] == "rejected"
    assert a.post(f"/api/agent/actions/{proposal['id']}/confirm").status_code == 409
    assert a.get(f"/api/matters/{matter['id']}").json()["status"] == "open"
    statuses = [e["status"] for e in a.get("/api/agent/actions").json()]
    assert sorted(statuses) == ["proposed", "rejected"]


def test_mark_deadline_done_through_confirmation(agent):
    a, _, matter, run = agent
    deadline = a.post(
        "/api/deadlines", json={"matter_id": matter["id"], "title": "Vista", "kind": "hearing", "due_on": "2027-02-01"}
    ).json()
    response, _ = run(use(call("mark_deadline_done", deadline_id=deadline["id"])), say("Listo para marcar."))
    proposal = response.json()["proposals"][0]
    a.post(f"/api/agent/actions/{proposal['id']}/confirm")
    assert a.get("/api/deadlines", params={"status": "done"}).json()[0]["id"] == deadline["id"]


def test_invalid_tool_arguments_are_reported_back_to_the_model(agent, seeded_db):
    _, _, _, run = agent
    response, llm = run(
        use(call("create_deadline", matter_id="00000000-0000-0000-0000-000000000000", title="X", due_on="mañana")),
        say("No pude crear el plazo."),
    )
    assert response.status_code == 200
    assert response.json()["proposals"] == []
    assert "error" in json.loads(llm.tool_results()[0]["content"])
    assert count_rows(seeded_db, "agent_actions") == 0


def test_proposal_for_unknown_matter_is_not_created(agent, seeded_db):
    _, _, _, run = agent
    response, llm = run(
        use(call("create_deadline", matter_id="00000000-0000-0000-0000-000000000000", title="X", due_on="2027-02-01")),
        say("Ese expediente no existe."),
    )
    assert response.json()["proposals"] == []
    assert json.loads(llm.tool_results()[0]["content"])["error"].startswith("Matter not found")


def test_unknown_tool_is_reported_back(agent):
    _, _, _, run = agent
    _, llm = run(use(call("delete_everything")), say("No puedo hacer eso."))
    assert json.loads(llm.tool_results()[0]["content"]) == {"error": "Unknown tool: delete_everything"}


def test_the_loop_is_bounded(agent):
    _, _, _, run = agent
    response, llm = run(*[use(call("search_clients", query="x"))] * 6)
    assert response.status_code == 200
    assert len(llm.requests) == 6
    assert response.json()["reply"].startswith("No he podido completar")


def test_provider_failure_is_a_502(agent):
    _, _, _, run = agent
    response, _ = run(LLMError("connection refused"))
    assert response.status_code == 502
    assert response.json() == {"detail": "AI assistant failed"}


def test_other_firms_cannot_decide_proposals(agent, api, seeded_db):
    a, _, matter, run = agent
    response, _ = run(
        use(call("create_deadline", matter_id=matter["id"], title="Recurso", due_on="2027-02-01")), say("ok")
    )
    proposal_id = response.json()["proposals"][0]["id"]
    b = api(USER_B)
    assert b.post(f"/api/agent/actions/{proposal_id}/confirm").status_code == 404
    assert b.get("/api/agent/actions").json() == []
    assert count_rows(seeded_db, "deadlines") == 0


def test_empty_conversation_is_rejected(agent):
    a, *_ = agent
    llm = ScriptedLLM()
    app.dependency_overrides[get_llm] = lambda: llm
    assert a.post("/api/agent/chat", json={"messages": []}).status_code == 422
    assert llm.requests == []


def test_deadline_window_is_computed_by_code(agent):
    from datetime import date, timedelta

    a, _, matter, run = agent
    today = date.today()
    for title, offset in (("Dentro", 9), ("Límite", 10), ("Fuera", 11)):
        a.post("/api/deadlines", json={"matter_id": matter["id"], "title": title,
                                       "due_on": (today + timedelta(days=offset)).isoformat()})
    _, llm = run(use(call("list_deadlines", within_days=10)), say("ok"))
    result = json.loads(llm.tool_results()[0]["content"])
    assert [d["title"] for d in result["items"]] == ["Dentro", "Límite"]
    assert result["total"] == 2
    assert result["desde"] == today.isoformat()
    assert result["hasta_incluido"] == (today + timedelta(days=10)).isoformat()


def test_prompt_states_tool_results_are_authoritative(agent):
    _, _, _, run = agent
    _, llm = run(say("ok"))
    assert "fuente de verdad" in llm.requests[0][0]["content"]
    assert "No muestres identificadores internos" in llm.requests[0][0]["content"]


def test_matter_tools_accept_the_matter_reference(agent, seeded_db):
    a, _, matter, run = agent
    response, llm = run(
        use(call("create_deadline", matter_id=matter["reference"], title="Revisar contestación", due_on="2027-01-12")),
        use(call("get_matter", matter_id=matter["reference"])),
        say("Preparado."),
    )
    [proposal] = response.json()["proposals"]
    assert proposal["matter_id"] == matter["id"]
    assert proposal["arguments"]["matter_id"] == matter["id"]  # stored resolved, so confirm works
    results = llm.tool_results()
    assert json.loads(results[1]["content"])["matter"]["reference"] == matter["reference"]
    assert a.post(f"/api/agent/actions/{proposal['id']}/confirm").json()["status"] == "executed"
    assert a.get("/api/deadlines").json()[0]["matter_reference"] == matter["reference"]


def test_unknown_reference_tells_the_model_how_to_recover(agent):
    _, _, _, run = agent
    _, llm = run(use(call("get_matter", matter_id="1999/0042")), say("No existe."))
    error = json.loads(llm.tool_results()[0]["content"])["error"]
    assert "Matter not found" in error and "search_matters" in error


def test_prompt_forbids_raw_json(agent):
    _, _, _, run = agent
    _, llm = run(say("ok"))
    assert "No muestres JSON" in llm.requests[0][0]["content"]


def test_actions_say_who_proposed_and_who_decided(agent):
    a, _, matter, run = agent
    response, _ = run(use(call("create_deadline", matter_id=matter["id"], title="Recurso", due_on="2027-02-01")), say("ok"))
    proposal_id = response.json()["proposals"][0]["id"]
    decision = a.post(f"/api/agent/actions/{proposal_id}/confirm").json()
    assert (decision["user_id"], decision["user_name"]) == (USER_A, "Ana")

    history = a.get("/api/agent/actions", params={"matter_id": matter["id"]}).json()
    assert {(e["status"], e["user_id"], e["user_name"]) for e in history} == {
        ("proposed", USER_A, "Ana"), ("executed", USER_A, "Ana"),
    }
    # existing fields are unchanged
    assert {"id", "tool", "arguments", "status", "summary", "matter_id", "proposal_id", "result", "created_at"} <= set(history[0])


def test_user_name_falls_back_to_the_email_of_the_current_user(agent, seeded_db):
    import psycopg

    with psycopg.connect(seeded_db, autocommit=True) as conn:
        conn.execute("update public.firm_members set full_name = '' where user_id = %s", (USER_A,))
    a, _, matter, run = agent
    run(use(call("search_clients", query="x")), say("ok"))
    [entry] = a.get("/api/agent/actions").json()
    assert entry["user_name"] == "a@demo.es"
