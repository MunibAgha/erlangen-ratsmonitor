from typing import Annotated, Literal

from pydantic import BaseModel, Field, field_validator

WORKFLOW_NAME = "ratsmonitor_summarize"
INPUT_TOKEN_BUDGET = 300_000
OUTPUT_TOKEN_BUDGET = 50_000
DOCUMENT_TOKEN_BUDGET = 270_000
MAX_DOCUMENTS = 14
MAX_PDFS = 4
MAX_PDF_BYTES = 10_000_000
MAX_HTML_BYTES = 4_000_000
MAX_DOCUMENT_CHARACTERS = 90_000
MAX_MAP_LOCATIONS = 8


def normalize_ratsinfo_url(value: str) -> str:
    from urllib.parse import urlsplit, urlunsplit

    candidate = value.strip()
    if candidate.startswith("/"):
        candidate = f"https://ratsinfo.erlangen.de{candidate}"
    parsed = urlsplit(candidate)
    if parsed.scheme != "https" or parsed.hostname != "ratsinfo.erlangen.de":
        raise ValueError("Bitte einen HTTPS-Link von ratsinfo.erlangen.de verwenden.")
    if parsed.username or parsed.password or parsed.port not in (None, 443):
        raise ValueError(
            "Der Ratsinfo-Link enthält unzulässige Zugangsdaten oder Ports."
        )
    if not parsed.path.startswith("/") or ".." in parsed.path.split("/"):
        raise ValueError("Der Ratsinfo-Pfad ist unzulässig.")
    return urlunsplit(("https", "ratsinfo.erlangen.de", parsed.path, parsed.query, ""))


class ReportRequest(BaseModel):
    url: str = Field(min_length=1, max_length=2_048)

    @field_validator("url")
    @classmethod
    def validate_url(cls, value: str) -> str:
        return normalize_ratsinfo_url(value)


class LinkTarget(BaseModel):
    url: str
    label: str


class PageContent(BaseModel):
    title: str
    text: str
    links: list[LinkTarget]


class DocumentPage(BaseModel):
    page: int = Field(ge=1, le=30)
    start: int = Field(ge=0)
    end: int = Field(ge=0)


class SourceCitation(BaseModel):
    url: str
    quote: str = Field(min_length=1, max_length=1_000)
    page: int | None = Field(default=None, ge=1, le=30)


class SourceDocument(BaseModel):
    id: str
    title: str
    url: str
    kind: Literal["html", "pdf"]
    text: str = ""
    pages: list[DocumentPage] = Field(default_factory=list)
    offset: int = Field(default=0, ge=0)
    finance_score: int = 0
    planning_score: int = 0
    truncated: bool = False
    error: str | None = None


class SourceMetadata(BaseModel):
    id: str
    title: str
    url: str
    kind: Literal["html", "pdf"]
    finance_score: int
    planning_score: int
    truncated: bool
    page_count: int | None = None
    error: str | None = None


class ImportResult(BaseModel):
    title: str
    documents: list[SourceDocument]
    warnings: list[str] = Field(default_factory=list)
    omitted_documents: int = 0


class KeyPoint(BaseModel):
    title: str
    text: str
    source_urls: list[str] = Field(default_factory=list)
    citations: list[SourceCitation] = Field(default_factory=list, max_length=3)


class FinancePoint(KeyPoint):
    amount: str | None = None


class PlanningPoint(KeyPoint):
    significance: Literal["hoch", "mittel", "niedrig"] = "mittel"


class MapLocationDraft(BaseModel):
    title: str = Field(min_length=1, max_length=200)
    street: str = Field(min_length=1, max_length=200)
    description: str = Field(min_length=1, max_length=2_000)
    status: Literal["antrag", "vorplanung", "beschluss", "information", "sonstiges"] = (
        "sonstiges"
    )
    source_urls: list[str] = Field(default_factory=list)
    citations: list[SourceCitation] = Field(default_factory=list, max_length=3)


class MapLocation(MapLocationDraft):
    latitude: float | None = None
    longitude: float | None = None
    display_name: str | None = None
    geocode_status: Literal["found", "unresolved"] = "unresolved"
    geocode_note: str | None = None


class GeocodeInput(BaseModel):
    locations: list[MapLocationDraft] = Field(default_factory=list, max_length=20)


class GeocodeResult(BaseModel):
    locations: list[MapLocation] = Field(default_factory=list)
    warnings: list[str] = Field(default_factory=list)


class ReportSummary(BaseModel):
    title: str
    overview: str
    highlights: list[KeyPoint] = Field(default_factory=list, max_length=4)
    key_points: list[KeyPoint] = Field(default_factory=list)
    finance: list[FinancePoint] = Field(default_factory=list)
    planning: list[PlanningPoint] = Field(default_factory=list)
    decisions: list[KeyPoint] = Field(default_factory=list)
    open_points: list[KeyPoint] = Field(default_factory=list)
    map_locations: list[MapLocationDraft] = Field(
        default_factory=list, max_length=MAX_MAP_LOCATIONS
    )
    warnings: list[str] = Field(default_factory=list)


BatchUrl = Annotated[str, Field(min_length=1, max_length=2_048)]
BatchWarning = Annotated[str, Field(min_length=1, max_length=300)]


class BatchCitation(BaseModel):
    url: BatchUrl
    quote: str = Field(min_length=1, max_length=200)
    page: int | None = Field(default=None, ge=1, le=30)


class BatchKeyPoint(BaseModel):
    title: str = Field(min_length=1, max_length=120)
    text: str = Field(min_length=1, max_length=300)
    source_urls: list[BatchUrl] = Field(default_factory=list, max_length=1)
    citations: list[BatchCitation] = Field(default_factory=list, max_length=1)


class BatchFinancePoint(BatchKeyPoint):
    amount: str | None = Field(default=None, max_length=100)


class BatchPlanningPoint(BatchKeyPoint):
    significance: Literal["hoch", "mittel", "niedrig"] = "mittel"


class BatchMapLocationDraft(BaseModel):
    title: str = Field(min_length=1, max_length=120)
    street: str = Field(min_length=1, max_length=200)
    description: str = Field(min_length=1, max_length=300)
    status: Literal["antrag", "vorplanung", "beschluss", "information", "sonstiges"] = (
        "sonstiges"
    )
    source_urls: list[BatchUrl] = Field(default_factory=list, max_length=1)
    citations: list[BatchCitation] = Field(default_factory=list, max_length=1)


class BatchSummary(BaseModel):
    title: str = Field(min_length=1, max_length=300)
    overview: str = Field(min_length=1, max_length=500)
    highlights: list[BatchKeyPoint] = Field(default_factory=list, max_length=2)
    key_points: list[BatchKeyPoint] = Field(default_factory=list, max_length=1)
    finance: list[BatchFinancePoint] = Field(default_factory=list, max_length=1)
    planning: list[BatchPlanningPoint] = Field(default_factory=list, max_length=1)
    decisions: list[BatchKeyPoint] = Field(default_factory=list, max_length=1)
    open_points: list[BatchKeyPoint] = Field(default_factory=list, max_length=1)
    map_locations: list[BatchMapLocationDraft] = Field(
        default_factory=list, max_length=1
    )
    warnings: list[BatchWarning] = Field(default_factory=list, max_length=1)


class SummarizeInput(BaseModel):
    title: str
    documents: list[SourceDocument]
    warnings: list[str] = Field(default_factory=list)


class SummaryResult(BaseModel):
    summary: ReportSummary
    input_tokens: int
    output_tokens: int
    tokens_estimated: bool = False
    cache_hit: bool = False
    cache_hits: int = 0
    cached_input_tokens: int = 0
    cached_output_tokens: int = 0
    warnings: list[str] = Field(default_factory=list)


class TokenUsage(BaseModel):
    input_tokens: int
    output_tokens: int
    input_budget: int = INPUT_TOKEN_BUDGET
    output_budget: int = OUTPUT_TOKEN_BUDGET
    tokens_estimated: bool = False
    cache_hits: int = 0
    cached_input_tokens: int = 0
    cached_output_tokens: int = 0


class ReportResult(BaseModel):
    request_url: str
    title: str
    summary: ReportSummary
    sources: list[SourceMetadata]
    usage: TokenUsage
    map_locations: list[MapLocation] = Field(default_factory=list)
    warnings: list[str] = Field(default_factory=list)
    omitted_documents: int = 0
