import asyncio
import hashlib
import re
from html.parser import HTMLParser
from io import BytesIO
from urllib.parse import parse_qs, urlencode, urljoin, urlsplit, urlunsplit

from .models import (
    DOCUMENT_TOKEN_BUDGET,
    MAX_DOCUMENT_CHARACTERS,
    MAX_DOCUMENTS,
    DocumentPage,
    KeyPoint,
    LinkTarget,
    MapLocationDraft,
    PageContent,
    ReportSummary,
    SourceCitation,
    SourceDocument,
    SourceMetadata,
    normalize_ratsinfo_url,
)

_BLOCK_TAGS = {
    "article",
    "br",
    "div",
    "h1",
    "h2",
    "h3",
    "h4",
    "li",
    "main",
    "p",
    "section",
    "table",
    "td",
    "th",
    "tr",
}
_SKIP_TAGS = {"script", "style", "noscript", "svg"}
_DROP_LINES = {
    "rechercheauswahl",
    "rss-feed",
    "startseite",
    "kalender",
    "organisation",
    "informationen",
    "mitglieder",
    "sitzungen",
}
_FINANCE_TERMS = {
    "haushalt",
    "finanz",
    "mittelbereitstellung",
    "mittel",
    "euro",
    "€",
    "kosten",
    "ausgaben",
    "einnahmen",
    "investition",
    "zuschuss",
    "förderung",
    "gebühr",
    "steuer",
    "hebesatz",
    "budget",
    "deckung",
    "einsparung",
    "mehrausgabe",
    "folgekosten",
    "personal",
    "stellenplan",
    "vergabe",
    "auftragswert",
}
_PLANNING_TERMS = {
    "stadtplanung",
    "stadtentwicklung",
    "städtebau",
    "städtebaulich",
    "bebauungsplan",
    "rahmenplan",
    "quartier",
    "baugebiet",
    "bauleitplanung",
    "flächennutzung",
    "verkehr",
    "mobilität",
    "straßenbahn",
    "radverkehr",
    "stellplatz",
    "parkplatz",
    "wohnen",
    "wohnbau",
    "bauen",
    "bauausschuss",
    "stadtquartier",
    "freiraum",
    "landschaft",
    "denkmal",
    "klimaschutz",
    "entwässerung",
    "hochwasser",
    "lärm",
    "beteiligung",
}
_ALLOWED_PATHS = {
    "/info.asp",
    "/si0040.asp",
    "/si0057.asp",
    "/to0040.php",
    "/vo0050.asp",
    "/vo0053.asp",
    "/to0050.asp",
    "/do0040.asp",
    "/getfile.asp",
}
_TEMPLATE_PATHS = {"/vo0050.asp", "/vo0053.asp", "/to0050.asp"}
_MEETING_PATHS = {"/si0057.asp", "/to0040.php"}


def _space(value: str) -> str:
    return re.sub(r"\s+", " ", value).strip()


def _clean_text(value: str) -> str:
    lines = []
    for line in value.replace("\f", "\n").splitlines():
        cleaned = _space(line)
        if cleaned and cleaned.casefold() not in _DROP_LINES:
            lines.append(cleaned)
    return "\n".join(lines)


class _PageParser(HTMLParser):
    def __init__(self, base_url: str) -> None:
        super().__init__(convert_charrefs=True)
        self.base_url = base_url
        self.parts: list[str] = []
        self.title_parts: list[str] = []
        self.links: list[LinkTarget] = []
        self._skip_depth = 0
        self._in_title = False
        self._href: str | None = None
        self._link_parts: list[str] = []

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        if tag in _SKIP_TAGS:
            self._skip_depth += 1
            return
        if self._skip_depth:
            return
        if tag == "title":
            self._in_title = True
        if tag == "a":
            self._href = dict(attrs).get("href")
            self._link_parts = []
        if tag in _BLOCK_TAGS:
            self.parts.append("\n")

    def handle_endtag(self, tag: str) -> None:
        if tag in _SKIP_TAGS:
            self._skip_depth = max(0, self._skip_depth - 1)
            return
        if self._skip_depth:
            return
        if tag == "title":
            self._in_title = False
        if tag == "a" and self._href is not None:
            self.links.append(
                LinkTarget(
                    url=urljoin(self.base_url, self._href),
                    label=_space("".join(self._link_parts)),
                )
            )
            self._href = None
            self._link_parts = []
        if tag in _BLOCK_TAGS:
            self.parts.append("\n")

    def handle_data(self, data: str) -> None:
        if self._skip_depth:
            return
        if self._in_title:
            self.title_parts.append(data)
        if self._href is not None:
            self._link_parts.append(data)
        self.parts.append(data)


def parse_html(html: str, base_url: str) -> PageContent:
    parser = _PageParser(base_url)
    parser.feed(html)
    parser.close()
    text = _clean_text("".join(parser.parts))
    title = _space("".join(parser.title_parts))
    if not title:
        title = text.splitlines()[0] if text else "Ratsinfo-Dokument"
    return PageContent(title=title, text=text, links=parser.links)


def same_ratsinfo_origin(url: str) -> bool:
    try:
        normalize_ratsinfo_url(url)
    except ValueError:
        return False
    return True


def canonical_ratsinfo_url(url: str) -> str:
    normalized = normalize_ratsinfo_url(url)
    parsed = urlsplit(normalized)
    query = parse_qs(parsed.query)
    path = parsed.path
    parameters = {key: values for key, values in query.items()}
    if path in _TEMPLATE_PATHS and "__kvonr" in query:
        path = "/vo0050.asp"
        parameters = {"__kvonr": query["__kvonr"]}
    elif path in _MEETING_PATHS and "__ksinr" in query:
        path = "/si0057.asp"
        parameters = {"__ksinr": query["__ksinr"]}
    elif path == "/to0050.asp" and "__ktonr" in query:
        parameters = {"__ktonr": query["__ktonr"]}
    elif path == "/getfile.asp" and "id" in query:
        parameters = {
            "id": query["id"],
            "type": query.get("type", ["do"]),
        }
    return urlunsplit(
        (
            "https",
            "ratsinfo.erlangen.de",
            path,
            urlencode(sorted(parameters.items()), doseq=True),
            "",
        )
    )


def allowed_ratsinfo_page(url: str) -> bool:
    if not same_ratsinfo_origin(url):
        return False
    return urlsplit(url).path in _ALLOWED_PATHS


def is_template_url(url: str) -> bool:
    return same_ratsinfo_origin(url) and urlsplit(url).path in _TEMPLATE_PATHS


def is_meeting_url(url: str) -> bool:
    return same_ratsinfo_origin(url) and urlsplit(url).path in _MEETING_PATHS


def is_pdf_url(url: str) -> bool:
    return same_ratsinfo_origin(url) and urlsplit(url).path == "/getfile.asp"


def relevance_scores(value: str) -> tuple[int, int]:
    folded = value.casefold()
    finance = sum(1 for term in _FINANCE_TERMS if term in folded)
    planning = sum(1 for term in _PLANNING_TERMS if term in folded)
    return min(finance, 20), min(planning, 20)


def estimate_tokens(text: str) -> int:
    return (len(text) + 2) // 3 if text else 0


def _shortened(text: str, limit: int) -> str:
    if len(text) <= limit:
        return text
    cutoff = max(1, limit - 12)
    shortened = text[:cutoff].rsplit(" ", 1)[0]
    return f"{shortened}\n[…]"


def deduplicate_documents(
    documents: list[SourceDocument],
) -> tuple[list[SourceDocument], int]:
    unique: list[SourceDocument] = []
    seen: set[tuple[str, str]] = set()
    duplicates = 0
    for document in documents:
        if document.text:
            digest = hashlib.sha256(document.text.encode("utf-8")).hexdigest()
            key = (document.kind, digest)
        else:
            key = (document.kind, document.url)
        if key in seen:
            duplicates += 1
            continue
        seen.add(key)
        unique.append(document)
    return unique, duplicates


def fit_documents_to_budget(
    documents: list[SourceDocument],
) -> tuple[list[SourceDocument], int, list[str]]:
    candidates = [document.model_copy(deep=True) for document in documents]
    ordered = sorted(
        enumerate(candidates),
        key=lambda item: (
            1 if item[0] == 0 else 0,
            item[1].finance_score + item[1].planning_score,
            -item[0],
        ),
        reverse=True,
    )
    selected: list[tuple[int, SourceDocument]] = []
    warnings: list[str] = []
    omitted = 0
    remaining = DOCUMENT_TOKEN_BUDGET
    for index, document in ordered:
        if len(selected) >= MAX_DOCUMENTS:
            omitted += 1
            continue
        if document.error or not document.text:
            selected.append((index, document))
            continue
        if len(document.text) > MAX_DOCUMENT_CHARACTERS:
            document.text = _shortened(document.text, MAX_DOCUMENT_CHARACTERS)
            document.truncated = True
            warnings.append(
                f"„{document.title}“ wurde auf {MAX_DOCUMENT_CHARACTERS:,} Zeichen gekürzt.".replace(
                    ",", "."
                )
            )
        tokens = estimate_tokens(document.text)
        if tokens > remaining:
            character_budget = remaining * 3
            if character_budget < 1_000:
                omitted += 1
                continue
            document.text = _shortened(document.text, character_budget)
            document.truncated = True
            tokens = estimate_tokens(document.text)
            warnings.append(
                f"„{document.title}“ wurde zur Einhaltung des Token-Limits gekürzt."
            )
        selected.append((index, document))
        remaining -= tokens
    selected.sort(key=lambda item: item[0])
    if omitted:
        warnings.append(
            f"{omitted} Dokumente wurden zur Einhaltung der Verarbeitungslimits ausgelassen."
        )
    return [document for _, document in selected], omitted, warnings


def source_metadata(document: SourceDocument) -> SourceMetadata:
    return SourceMetadata(
        id=document.id,
        title=document.title,
        url=document.url,
        kind=document.kind,
        finance_score=document.finance_score,
        planning_score=document.planning_score,
        truncated=document.truncated,
        page_count=len(document.pages) or None,
        error=document.error,
    )


def _clean_citation(
    citation: SourceCitation, document: SourceDocument
) -> SourceCitation | None:
    if citation.url != document.url:
        return None
    quote = citation.quote.strip()
    if not quote:
        return None
    if document.kind == "html":
        if _space(quote).casefold() not in _space(document.text).casefold():
            return None
        return SourceCitation(url=citation.url, quote=_space(quote))

    pages: list[int] = []
    start = 0
    while (index := document.text.find(quote, start)) >= 0:
        absolute_index = document.offset + index
        page = next(
            (
                candidate.page
                for candidate in document.pages
                if candidate.start <= absolute_index < candidate.end
            ),
            None,
        )
        if page is not None:
            pages.append(page)
        start = index + len(quote)
    unique_pages = list(dict.fromkeys(pages))
    if citation.page is not None and citation.page not in unique_pages:
        return None
    page = citation.page or (unique_pages[0] if len(unique_pages) == 1 else None)
    if page is None:
        return None
    return SourceCitation(url=citation.url, quote=quote, page=page)


def _clean_point_citations(
    point: KeyPoint | MapLocationDraft,
    documents: list[SourceDocument],
    warnings: list[str],
) -> None:
    allowed = {document.url: document for document in documents}
    source_urls = [url for url in point.source_urls if url in allowed]
    citations: list[SourceCitation] = []
    seen: set[tuple[str, int | None, str]] = set()
    for citation in point.citations:
        document = allowed.get(citation.url)
        cleaned = _clean_citation(citation, document) if document else None
        if cleaned is None:
            warnings.append(
                f"Eine nicht belegbare Quellenstelle wurde entfernt: „{point.title}“."
            )
            continue
        key = (cleaned.url, cleaned.page, cleaned.quote)
        if key not in seen:
            citations.append(cleaned)
            seen.add(key)
        source_urls.append(cleaned.url)
    point.source_urls = list(dict.fromkeys(source_urls))
    point.citations = citations


def validate_summary_sources(
    summary: ReportSummary, documents: list[SourceDocument]
) -> tuple[ReportSummary, list[str]]:
    cleaned = summary.model_copy(deep=True)
    warnings: list[str] = []
    for field_name in (
        "highlights",
        "key_points",
        "finance",
        "planning",
        "decisions",
        "open_points",
    ):
        valid_points = []
        for point in getattr(cleaned, field_name):
            _clean_point_citations(point, documents, warnings)
            if point.source_urls:
                valid_points.append(point)
            else:
                warnings.append(
                    f"Ein Punkt ohne belegbare Quelle wurde entfernt: „{point.title}“."
                )
        setattr(cleaned, field_name, valid_points)

    valid_locations = []
    for point in cleaned.map_locations:
        _clean_point_citations(point, documents, warnings)
        if not point.source_urls:
            street = _space(point.street).casefold()
            point.source_urls = [
                document.url
                for document in documents
                if street and street in document.text.casefold()
            ][:3]
            if point.source_urls:
                warnings.append(
                    f"Die Quelle für „{point.title}“ wurde über den im Dokument belegten Straßennamen zugeordnet."
                )
        if point.source_urls:
            valid_locations.append(point)
        else:
            warnings.append(
                f"Ein Kartenort ohne belegbare Quelle wurde entfernt: „{point.title}“."
            )
    cleaned.map_locations = valid_locations
    return cleaned, warnings


def _read_pdf_pages(content: bytes) -> list[str]:
    from pypdf import PdfReader

    reader = PdfReader(BytesIO(content))
    return [
        _clean_text(reader.pages[index].extract_text() or "")
        for index in range(min(30, len(reader.pages)))
    ]


def mark_pdf_pages(pages: list[str]) -> tuple[str, list[DocumentPage]]:
    parts: list[str] = []
    markers: list[DocumentPage] = []
    position = 0
    for index, text in enumerate(pages, start=1):
        marker = f"[PDF-Seite {index}]\n"
        parts.append(marker)
        position += len(marker)
        start = position
        parts.append(text)
        position += len(text)
        markers.append(DocumentPage(page=index, start=start, end=position))
        parts.append("\n")
        position += 1
    return "".join(parts), markers


async def extract_pdf_pages(content: bytes) -> list[str]:
    from pypdf.errors import PdfReadError

    try:
        return await asyncio.wait_for(
            asyncio.to_thread(_read_pdf_pages, content), timeout=60
        )
    except TimeoutError:
        raise RuntimeError("Die PDF-Verarbeitung hat zu lange gedauert.") from None
    except (OSError, ValueError, PdfReadError):
        raise RuntimeError("Das PDF konnte nicht gelesen werden.") from None


async def extract_pdf_text(content: bytes) -> str:
    pages = await extract_pdf_pages(content)
    return _clean_text("\n".join(pages))
