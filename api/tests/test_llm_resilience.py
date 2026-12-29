"""Provider limits and tolerant parsing: what keeps the free AI tier usable in production."""

from types import SimpleNamespace

import httpx
import openai
import pytest

from app.llm import AIRateLimited, OpenAICompatibleLLM, get_llm
from app.main import app
from app.services.drafting import parse_draft
from tests.conftest import USER_A


def rate_limit(seconds: float) -> openai.RateLimitError:
    response = httpx.Response(
        429, headers={"retry-after": str(seconds)}, request=httpx.Request("POST", "https://llm.test/v1")
    )
    return openai.RateLimitError("Rate limit reached", response=response, body=None)


def reply(text: str):
    return SimpleNamespace(choices=[SimpleNamespace(message=SimpleNamespace(content=text, tool_calls=None))])


class FakeCompletions:
    def __init__(self, *outcomes):
        self.outcomes, self.calls = list(outcomes), []

    def create(self, **kwargs):
        self.calls.append(kwargs)
        outcome = self.outcomes.pop(0)
        if isinstance(outcome, Exception):
            raise outcome
        return outcome


def llm_with(*outcomes, **settings) -> tuple[OpenAICompatibleLLM, FakeCompletions]:
    llm = OpenAICompatibleLLM("https://llm.test/v1", "main-model", "key", **settings)
    fake = FakeCompletions(*outcomes)
    llm.client = SimpleNamespace(chat=SimpleNamespace(completions=fake))
    llm.sleep = lambda seconds: None
    return llm, fake


# Rate limits -------------------------------------------------------------------


def test_short_rate_limit_is_retried_once():
    llm, fake = llm_with(rate_limit(2), reply("hola"))
    assert llm.complete_text("s", "u") == "hola"
    assert len(fake.calls) == 2


def test_long_rate_limit_reports_the_wait():
    llm, fake = llm_with(rate_limit(34))
    with pytest.raises(AIRateLimited) as error:
        llm.complete_text("s", "u")
    assert error.value.retry_after == 34
    assert len(fake.calls) == 1


def test_fallback_model_is_used_when_the_main_one_is_rate_limited():
    llm, fake = llm_with(rate_limit(34), reply("desde el respaldo"), fallback_model="backup-model")
    assert llm.complete_text("s", "u") == "desde el respaldo"
    assert [c["model"] for c in fake.calls] == ["main-model", "backup-model"]


def test_both_models_limited_reports_the_shortest_wait():
    llm, _ = llm_with(rate_limit(34), rate_limit(12), fallback_model="backup-model")
    with pytest.raises(AIRateLimited) as error:
        llm.complete_text("s", "u")
    assert error.value.retry_after == 12


def test_reasoning_effort_and_max_tokens_are_sent_when_configured():
    llm, fake = llm_with(reply("ok"), reasoning_effort="low")
    llm.complete_text("s", "u", max_tokens=1500)
    assert fake.calls[0]["max_tokens"] == 1500
    assert fake.calls[0]["extra_body"] == {"reasoning_effort": "low"}


def test_reasoning_effort_is_not_sent_by_default():
    llm, fake = llm_with(reply("ok"))
    llm.complete_text("s", "u")
    assert "extra_body" not in fake.calls[0]


class Limited:
    def complete_json(self, system, user, **kwargs):
        raise AIRateLimited(34)

    def complete_text(self, system, user, **kwargs):
        raise AIRateLimited(34)

    def chat(self, messages, tools, **kwargs):
        raise AIRateLimited(34)


def test_rate_limit_is_a_429_with_retry_after_on_every_ai_endpoint(api):
    a = api(USER_A)
    client = a.post("/api/clients", json={"full_name": "Cliente"}).json()
    matter = a.post("/api/matters", json={"client_id": client["id"], "title": "Asunto"}).json()
    app.dependency_overrides[get_llm] = lambda: Limited()

    for response in (
        a.post(f"/api/matters/{matter['id']}/drafts", json={"kind": "escrito", "purpose": "Impugnar"}),
        a.post("/api/agent/chat", json={"messages": [{"role": "user", "content": "hola"}]}),
    ):
        assert response.status_code == 429
        assert response.json() == {"detail": "AI rate limited", "retry_after": 34}
        assert response.headers["retry-after"] == "34"


# Tolerant draft parsing ----------------------------------------------------------


@pytest.mark.parametrize(
    ("raw", "title", "body_start"),
    [
        ("TÍTULO: Escrito de impugnación\n\nAL JUZGADO\n\nTexto.", "Escrito de impugnación", "AL JUZGADO"),
        ("Título: Asunto del correo\nEstimada Carmen:\n\nTexto.", "Asunto del correo", "Estimada Carmen:"),
        ("ASUNTO: Estado de su expediente\n\nEstimado cliente:", "Estado de su expediente", "Estimado cliente:"),
        ('{"title": "Escrito JSON", "body": "AL JUZGADO\\n\\nTexto."}', "Escrito JSON", "AL JUZGADO"),
        ('```json\n{"title": "En bloque", "body": "Cuerpo"}\n```', "En bloque", "Cuerpo"),
        ("AL JUZGADO DE PRIMERA INSTANCIA\n\nTexto sin título.", "Borrador: Impugnar la oposición", "AL JUZGADO"),
        ("**TÍTULO:** Con negritas\n\nCuerpo", "Con negritas", "Cuerpo"),
    ],
    ids=["titulo", "titulo-minusculas", "asunto", "json", "json-en-bloque", "sin-titulo", "markdown"],
)
def test_draft_parsing_tolerates_the_shapes_models_return(raw, title, body_start):
    draft = parse_draft(raw, "Impugnar la oposición")
    assert draft.title == title
    assert draft.body.startswith(body_start)


@pytest.mark.parametrize("raw", ["", "   ", "TÍTULO: Solo título"], ids=["vacio", "espacios", "sin-cuerpo"])
def test_draft_without_body_is_rejected(raw):
    assert parse_draft(raw, "x") is None
