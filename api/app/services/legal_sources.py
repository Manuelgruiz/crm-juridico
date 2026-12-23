"""Official legal sources from the BOE open-data API (free, no key).

The current consolidated text of an article is fetched from
https://www.boe.es/datosabiertos/api/legislacion-consolidada and linked to its official
page, so lawyers and the assistant quote the law instead of recalling it.
Case law (CENDOJ) has no public API and is out of scope.
"""

import re
import time
import xml.etree.ElementTree as ET
from dataclasses import dataclass
from typing import Protocol

import httpx

from app.errors import DomainError, NotFound

API = "https://www.boe.es/datosabiertos/api/legislacion-consolidada/id"
CACHE_SECONDS = 24 * 3600


@dataclass(frozen=True)
class Law:
    code: str
    boe_id: str
    title: str
    aliases: tuple[str, ...]


LAWS = [
    Law("LEC", "BOE-A-2000-323", "Ley 1/2000, de 7 de enero, de Enjuiciamiento Civil",
        ("Ley de Enjuiciamiento Civil", "LEC")),
    Law("LECRIM", "BOE-A-1882-6036", "Ley de Enjuiciamiento Criminal",
        ("Ley de Enjuiciamiento Criminal", "LECrim")),
    Law("ET", "BOE-A-2015-11430", "Estatuto de los Trabajadores (Real Decreto Legislativo 2/2015)",
        ("Estatuto de los Trabajadores", "ET")),
    Law("LRJS", "BOE-A-2011-15936", "Ley 36/2011, reguladora de la jurisdicción social",
        ("Ley reguladora de la jurisdicción social", "LRJS")),
    Law("CC", "BOE-A-1889-4763", "Código Civil", ("Código Civil", "CC")),
    Law("CP", "BOE-A-1995-25444", "Ley Orgánica 10/1995, del Código Penal", ("Código Penal", "CP")),
    Law("LPAC", "BOE-A-2015-10565", "Ley 39/2015, del Procedimiento Administrativo Común",
        ("Ley 39/2015", "LPACAP", "LPAC")),
    Law("LJCA", "BOE-A-1998-16718", "Ley 29/1998, reguladora de la Jurisdicción Contencioso-administrativa",
        ("Ley 29/1998", "LJCA")),
    Law("LOEX", "BOE-A-2000-544", "Ley Orgánica 4/2000, sobre derechos y libertades de los extranjeros",
        ("Ley Orgánica 4/2000", "LO 4/2000", "LOEX")),
    Law("LOPJ", "BOE-A-1985-12666", "Ley Orgánica 6/1985, del Poder Judicial",
        ("Ley Orgánica del Poder Judicial", "Ley Orgánica 6/1985", "LOPJ")),
]
BY_CODE = {law.code: law for law in LAWS}
ARTICLE_ID = re.compile(r"^\d{1,4}(bis|ter|quater)?$")


class UnknownLaw(NotFound):
    pass


class ArticleNotFound(NotFound):
    pass


class SourceUnavailable(DomainError):
    status_code = 502


@dataclass(frozen=True)
class ParsedArticle:
    title: str
    text: str
    in_force_since: str


@dataclass(frozen=True)
class Citation:
    law: str
    article: str
    label: str
    url: str


def article_url(law: Law, article: str) -> str:
    return f"https://www.boe.es/buscar/act.php?id={law.boe_id}#a{article}"


def get_law(code: str) -> Law:
    law = BY_CODE.get(code.upper())
    if law is None:
        raise UnknownLaw("Unknown law")
    return law


# BOE access ------------------------------------------------------------------


class BoeClient(Protocol):
    def fetch_block(self, boe_id: str, block: str) -> str: ...


class HttpBoeClient:
    def fetch_block(self, boe_id: str, block: str) -> str:
        try:
            response = httpx.get(
                f"{API}/{boe_id}/texto/bloque/{block}", headers={"Accept": "application/xml"}, timeout=15
            )
        except httpx.HTTPError:
            raise SourceUnavailable("Official source unavailable") from None
        if response.status_code == 404:
            raise ArticleNotFound("Article not found")
        if response.status_code >= 400:
            raise SourceUnavailable("Official source unavailable")
        return response.text


def get_boe_client() -> BoeClient:
    return HttpBoeClient()


def parse_article_xml(xml: str) -> ParsedArticle:
    """Keeps the last <version>, which is the text currently in force."""
    try:
        block = ET.fromstring(xml).find("./data/bloque")
    except ET.ParseError:
        raise SourceUnavailable("Official source unavailable") from None
    if block is None or not block.findall("version"):
        raise ArticleNotFound("Article not found")
    current = block.findall("version")[-1]
    paragraphs = [" ".join("".join(p.itertext()).split()) for p in current.iter("p")]
    since = current.get("fecha_vigencia", "")
    return ParsedArticle(
        title=block.get("titulo", ""),
        text="\n".join(p for p in paragraphs if p),
        in_force_since=f"{since[:4]}-{since[4:6]}-{since[6:8]}" if len(since) == 8 else "",
    )


_cache: dict[tuple[str, str], tuple[float, ParsedArticle]] = {}


def clear_cache() -> None:
    _cache.clear()


def get_article(boe: BoeClient, law_code: str, article: str) -> tuple[Law, ParsedArticle]:
    law = get_law(law_code)
    article = article.lower()
    key = (law.code, article)
    cached = _cache.get(key)
    if cached and time.monotonic() - cached[0] < CACHE_SECONDS:
        return law, cached[1]
    parsed = parse_article_xml(boe.fetch_block(law.boe_id, f"a{article}"))
    _cache[key] = (time.monotonic(), parsed)
    return law, parsed


# Citation detection ----------------------------------------------------------

_ALIASES = sorted(((alias, law) for law in LAWS for alias in law.aliases), key=lambda item: -len(item[0]))
_ALIAS_TO_LAW = {alias.lower(): law for alias, law in _ALIASES}
CITATION = re.compile(
    r"\bart(?:[íi]culo|\.)?\s*(\d{1,4})((?:\.\d+)*(?:\.[a-z])?)(?:\s*(bis|ter|quater))?"
    r"\s*,?\s*(?:(?:de\s+la|del|de)\s+)?("
    + "|".join(re.escape(alias) for alias, _ in _ALIASES)
    + r")\b",
    re.IGNORECASE,
)


def find_citations(text: str) -> list[Citation]:
    """Article citations such as "art. 818.2 de la LEC", deduplicated in reading order."""
    seen: set[tuple[str, str]] = set()
    citations: list[Citation] = []
    for match in CITATION.finditer(text):
        law = _ALIAS_TO_LAW[match.group(4).lower()]
        article = match.group(1) + (match.group(3) or "").lower()
        if (law.code, article) in seen:
            continue
        seen.add((law.code, article))
        citations.append(Citation(law.code, article, match.group(0).strip(), article_url(law, article)))
    return citations
