import pytest
from fastapi.testclient import TestClient

from app.auth import CurrentUser, get_current_user
from app.main import app
from app.services.legal_sources import (
    ArticleNotFound,
    SourceUnavailable,
    find_citations,
    get_boe_client,
    parse_article_xml,
)

TWO_VERSIONS = """<?xml version="1.0" encoding="utf-8"?>
<response><status><code>200</code><text>ok</text></status><data>
  <bloque id="a130" tipo="precepto" titulo="Art&#237;culo 130">
    <version id_norma="BOE-A-2000-323" fecha_publicacion="20000108" fecha_vigencia="20010108">
      <p class="articulo">Art&#237;culo 130. D&#237;as y horas h&#225;biles.</p>
      <p class="parrafo">2. Son d&#237;as h&#225;biles todos los del a&#241;o, excepto los domingos.</p>
    </version>
    <version id_norma="BOE-A-2020-1" fecha_publicacion="20201231" fecha_vigencia="20210101">
      <p class="articulo">Art&#237;culo 130. D&#237;as y horas h&#225;biles.</p>
      <p class="parrafo">2. Son d&#237;as inh&#225;biles los s&#225;bados y domingos.</p>
    </version>
  </bloque>
</data></response>"""


class FakeBoe:
    def __init__(self, xml: str = TWO_VERSIONS, error: Exception | None = None):
        self.xml, self.error, self.calls = xml, error, []

    def fetch_block(self, boe_id: str, block: str) -> str:
        self.calls.append((boe_id, block))
        if self.error:
            raise self.error
        return self.xml


@pytest.fixture
def client():
    from app.services import legal_sources

    legal_sources.clear_cache()
    app.dependency_overrides[get_current_user] = lambda: CurrentUser(id="u", email="u@demo.es", access_token="t")

    def use(boe: FakeBoe) -> TestClient:
        app.dependency_overrides[get_boe_client] = lambda: boe
        return TestClient(app)

    yield use
    app.dependency_overrides.clear()


def test_parse_keeps_only_the_current_version():
    article = parse_article_xml(TWO_VERSIONS)
    assert article.title == "Artículo 130"
    assert article.text == "Artículo 130. Días y horas hábiles.\n2. Son días inhábiles los sábados y domingos."
    assert article.in_force_since == "2021-01-01"


def test_get_article_returns_official_text_and_link(client):
    boe = FakeBoe()
    response = client(boe).get("/api/legal-sources/LEC/130")
    assert response.status_code == 200
    assert response.json() == {
        "law": "LEC",
        "law_title": "Ley 1/2000, de 7 de enero, de Enjuiciamiento Civil",
        "article": "130",
        "title": "Artículo 130",
        "text": "Artículo 130. Días y horas hábiles.\n2. Son días inhábiles los sábados y domingos.",
        "in_force_since": "2021-01-01",
        "boe_id": "BOE-A-2000-323",
        "url": "https://www.boe.es/buscar/act.php?id=BOE-A-2000-323#a130",
    }
    assert boe.calls == [("BOE-A-2000-323", "a130")]


def test_law_codes_are_case_insensitive_and_bis_articles_are_supported(client):
    boe = FakeBoe()
    assert client(boe).get("/api/legal-sources/lec/135bis").status_code == 200
    assert boe.calls == [("BOE-A-2000-323", "a135bis")]


def test_articles_are_cached(client):
    boe = FakeBoe()
    api = client(boe)
    api.get("/api/legal-sources/LEC/130")
    api.get("/api/legal-sources/LEC/130")
    assert len(boe.calls) == 1


def test_catalog_lists_the_supported_laws(client):
    catalog = client(FakeBoe()).get("/api/legal-sources").json()
    codes = {law["code"] for law in catalog}
    assert {"LEC", "ET", "LRJS", "CC", "CP", "LECRIM", "LPAC", "LJCA", "LOEX", "LOPJ"} <= codes


def test_unknown_law(client):
    response = client(FakeBoe()).get("/api/legal-sources/XYZ/1")
    assert response.status_code == 404
    assert response.json() == {"detail": "Unknown law"}


def test_unknown_article(client):
    response = client(FakeBoe(error=ArticleNotFound("Article not found"))).get("/api/legal-sources/LEC/9999")
    assert response.status_code == 404
    assert response.json() == {"detail": "Article not found"}


def test_boe_down_is_a_502_and_is_not_cached(client):
    down = FakeBoe(error=SourceUnavailable("Official source unavailable"))
    assert client(down).get("/api/legal-sources/LEC/130").json() == {"detail": "Official source unavailable"}
    assert client(FakeBoe()).get("/api/legal-sources/LEC/130").status_code == 200


def test_invalid_article_format_is_rejected(client):
    boe = FakeBoe()
    assert client(boe).get("/api/legal-sources/LEC/abc").status_code == 422
    assert boe.calls == []


def test_requires_authentication():
    assert TestClient(app).get("/api/legal-sources/LEC/130").status_code == 401


@pytest.mark.parametrize(
    ("text", "expected"),
    [
        ("conforme al art. 818.2 de la LEC.", [("LEC", "818")]),
        ("(art. 54.2.e del Estatuto de los Trabajadores)", [("ET", "54")]),
        ("según el artículo 135 bis de la Ley de Enjuiciamiento Civil", [("LEC", "135bis")]),
        ("Artículo 43 LRJS y art. 1902 del Código Civil", [("LRJS", "43"), ("CC", "1902")]),
        ("el art. 234 del CP y el art. 818 LEC, otra vez art. 818 de la LEC", [("CP", "234"), ("LEC", "818")]),
        ("Ley 39/2015, art. 30 de la Ley 39/2015", [("LPAC", "30")]),
        ("sin citas, solo 10 artículos de lujo", []),
    ],
)
def test_find_citations(text, expected):
    assert [(c.law, c.article) for c in find_citations(text)] == expected


def test_citation_carries_the_official_link():
    [citation] = find_citations("art. 818.2 de la LEC")
    assert citation.url == "https://www.boe.es/buscar/act.php?id=BOE-A-2000-323#a818"
    assert citation.label == "art. 818.2 de la LEC"


def test_deadline_calculation_cites_its_sources(client):
    body = client(FakeBoe()).post(
        "/api/deadlines/calculate", json={"notified_on": "2027-03-08", "amount": 10, "unit": "business_days"}
    ).json()
    assert {(s["law"], s["article"]) for s in body["sources"]} == {("LEC", "130"), ("LEC", "133"), ("LEC", "135")}
    assert all(s["url"].startswith("https://www.boe.es/buscar/act.php?id=BOE-A-2000-323#a") for s in body["sources"])
