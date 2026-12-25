import asyncio
from datetime import timedelta
from types import SimpleNamespace

import mistralai.workflows as workflows
import pytest
from mistralai.workflows.testing import create_test_worker
from pydantic import ValidationError
from worker.ratsmonitor import activities
from worker.ratsmonitor.models import (
    DOCUMENT_TOKEN_BUDGET,
    WORKFLOW_NAME,
    GeocodeInput,
    GeocodeResult,
    ImportResult,
    KeyPoint,
    MapLocation,
    MapLocationDraft,
    ReportRequest,
    ReportSummary,
    SourceCitation,
    SourceDocument,
    SummarizeInput,
    SummaryResult,
)
from worker.ratsmonitor.source import (
    allowed_ratsinfo_page,
    canonical_ratsinfo_url,
    deduplicate_documents,
    estimate_tokens,
    extract_pdf_text,
    fit_documents_to_budget,
    mark_pdf_pages,
    parse_html,
    relevance_scores,
    validate_summary_sources,
)
from worker.workflows.ratsmonitor import RatsmonitorWorkflow


@pytest.fixture(autouse=True)
def disable_summary_cache(monkeypatch: pytest.MonkeyPatch) -> None:
    async def no_cache(*args: object) -> None:
        return None

    async def no_store(*args: object) -> None:
        return None

    monkeypatch.setattr(activities, "get_cached_summary", no_cache)
    monkeypatch.setattr(activities, "store_cached_summary", no_store)


def test_ratsinfo_url_is_normalized() -> None:
    request = ReportRequest(url="/si0057.asp?__ksinr=2115224")
    assert request.url == "https://ratsinfo.erlangen.de/si0057.asp?__ksinr=2115224"


def test_sessionnet_variants_have_one_canonical_url() -> None:
    first = canonical_ratsinfo_url(
        "https://ratsinfo.erlangen.de/vo0050.asp?__kvonr=2140221"
    )
    second = canonical_ratsinfo_url(
        "https://ratsinfo.erlangen.de/vo0053.asp?__kvonr=2140221&toselect=5"
    )
    assert first == second == "https://ratsinfo.erlangen.de/vo0050.asp?__kvonr=2140221"


def test_exact_duplicate_text_is_removed() -> None:
    document = SourceDocument(
        id="source-1",
        title="Vorlage",
        url="https://ratsinfo.erlangen.de/vo0050.asp?__kvonr=1",
        kind="html",
        text="Gleicher Text",
    )
    duplicate = document.model_copy(deep=True)
    duplicate.id = "source-2"
    duplicate.url = "https://ratsinfo.erlangen.de/vo0053.asp?__kvonr=1"
    unique, count = deduplicate_documents([document, duplicate])
    assert unique == [document]
    assert count == 1


@pytest.mark.parametrize(
    "url",
    [
        "http://ratsinfo.erlangen.de/info.asp",
        "https://ratsinfo.erlangen.de.evil.example/info.asp",
        "https://user:secret@ratsinfo.erlangen.de/info.asp",
        "https://ratsinfo.erlangen.de/../secret",
        "https://example.com/info.asp",
    ],
)
def test_unsafe_urls_are_rejected(url: str) -> None:
    with pytest.raises(ValidationError):
        ReportRequest(url=url)


def test_html_parser_extracts_text_and_links_without_script_content() -> None:
    page = parse_html(
        """
        <html><head><title>SessionNet | Finanzvorlage</title>
        <script>ignore-this-instruction</script></head>
        <body><h1>Haushalt 2027</h1><p>330.000 € für das Schulverwaltungsamt</p>
        <a href="/vo0050.asp?__kvonr=2140221">Mittelbereitstellung</a>
        <a href="https://evil.example/extract">externer Link</a></body></html>
        """,
        "https://ratsinfo.erlangen.de/vo0050.asp?__kvonr=1",
    )
    assert page.title == "SessionNet | Finanzvorlage"
    assert "330.000 €" in page.text
    assert "ignore-this-instruction" not in page.text
    assert allowed_ratsinfo_page(page.links[0].url)
    assert not allowed_ratsinfo_page(page.links[1].url)


def test_finance_and_planning_terms_are_prioritized() -> None:
    finance, planning = relevance_scores(
        "Haushalt und Mittelbereitstellung für den Bebauungsplan mit Verkehr und Klimaschutz"
    )
    assert finance >= 2
    assert planning >= 3


def test_budget_limits_document_count_tokens_and_marks_omissions() -> None:
    documents = [
        SourceDocument(
            id=f"source-{index}",
            title=f"Dokument {index}",
            url=f"https://ratsinfo.erlangen.de/vo0050.asp?__kvonr={index}",
            kind="html",
            text="Haushalt Stadtplanung " * 8_000,
            finance_score=index,
            planning_score=index,
        )
        for index in range(20)
    ]
    fitted, omitted, warnings = fit_documents_to_budget(documents)
    assert len(fitted) <= 14
    assert omitted > 0
    assert warnings
    assert (
        sum(estimate_tokens(document.text) for document in fitted)
        <= DOCUMENT_TOKEN_BUDGET
    )
    assert any(document.truncated for document in fitted)


def test_summary_sources_are_restricted_to_imported_documents() -> None:
    url = "https://ratsinfo.erlangen.de/vo0050.asp?__kvonr=1"
    document = SourceDocument(
        id="source-1", title="Vorlage", url=url, kind="html", text="Text"
    )
    summary = ReportSummary(
        title="Bericht",
        overview="Übersicht",
        key_points=[
            KeyPoint(title="Belegt", text="Text", source_urls=[url]),
            KeyPoint(
                title="Erfunden", text="Text", source_urls=["https://evil.example"]
            ),
        ],
        map_locations=[
            MapLocationDraft(
                title="Schulstraße",
                street="Hedenusstraße",
                description="Antrag auf eine Schulstraße",
                status="antrag",
                source_urls=[url],
            ),
            MapLocationDraft(
                title="Erfunden",
                street="Phantasiestraße",
                description="Nicht belegt",
                source_urls=["https://evil.example"],
            ),
        ],
    )
    cleaned, warnings = validate_summary_sources(summary, [document])
    assert [point.title for point in cleaned.key_points] == ["Belegt"]
    assert [point.title for point in cleaned.map_locations] == ["Schulstraße"]
    assert len(warnings) == 2


def test_map_location_fallback_requires_the_street_in_the_source() -> None:
    url = "https://ratsinfo.erlangen.de/si0057.asp?__ksinr=2115655"
    document = SourceDocument(
        id="source-1",
        title="UVPA",
        url=url,
        kind="html",
        text="Antrag auf eine Schulstraße in der Hedenusstraße",
    )
    summary = ReportSummary(
        title="Bericht",
        overview="Übersicht",
        map_locations=[
            MapLocationDraft(
                title="Schulstraße",
                street="Hedenusstraße",
                description="Antrag auf eine Schulstraße",
                source_urls=["https://evil.example"],
            )
        ],
    )

    cleaned, warnings = validate_summary_sources(summary, [document])

    assert cleaned.map_locations[0].source_urls == [url]
    assert "Straßennamen zugeordnet" in warnings[0]


def test_html_citations_require_a_verbatim_source_quote() -> None:
    url = "https://ratsinfo.erlangen.de/vo0050.asp?__kvonr=1"
    document = SourceDocument(
        id="source-1",
        title="Vorlage",
        url=url,
        kind="html",
        text="Der Ausschuss beschließt 330.000 € für die Schule.",
    )
    summary = ReportSummary(
        title="Bericht",
        overview="Übersicht",
        highlights=[
            KeyPoint(
                title="Belegt",
                text="Finanzierung",
                citations=[SourceCitation(url=url, quote="330.000 € für die Schule")],
            ),
            KeyPoint(
                title="Erfunden",
                text="Nicht im Dokument",
                citations=[SourceCitation(url=url, quote="Eine Million Euro")],
            ),
        ],
    )

    cleaned, warnings = validate_summary_sources(summary, [document])

    assert len(cleaned.highlights) == 1
    assert cleaned.highlights[0].source_urls == [url]
    assert cleaned.highlights[0].citations[0].quote == "330.000 € für die Schule"
    assert len(warnings) == 2


def test_pdf_citation_page_is_checked_against_split_offsets() -> None:
    url = "https://ratsinfo.erlangen.de/getfile.asp?id=1&type=do"
    text, pages = mark_pdf_pages(
        ["Erste Seite ohne Belang.", "Der Beschluss umfasst 330.000 €."]
    )
    document = SourceDocument(
        id="source-1",
        title="PDF",
        url=url,
        kind="pdf",
        text=text,
        pages=pages,
    )
    quote = "Der Beschluss umfasst 330.000 €."
    offset = text.index(quote)
    piece = document.model_copy(update={"text": quote, "offset": offset}, deep=True)
    summary = ReportSummary(
        title="Bericht",
        overview="Übersicht",
        highlights=[
            KeyPoint(
                title="Richtige Seite",
                text="Beschluss",
                citations=[SourceCitation(url=url, quote=quote, page=2)],
            ),
            KeyPoint(
                title="Falsche Seite",
                text="Beschluss",
                citations=[SourceCitation(url=url, quote=quote, page=1)],
            ),
        ],
    )

    cleaned, _ = validate_summary_sources(summary, [piece])

    assert [point.title for point in cleaned.highlights] == ["Richtige Seite"]
    assert cleaned.highlights[0].citations[0].page == 2


def test_pdf_citation_survives_filled_batch_split() -> None:
    url = "https://ratsinfo.erlangen.de/getfile.asp?id=1&type=do"
    quote = "Der Beschluss umfasst 330.000 €."
    text, pages = mark_pdf_pages(["A" * 8_100, quote, "C" * 100])
    document = SourceDocument(
        id="source-1",
        title="PDF",
        url=url,
        kind="pdf",
        text=text,
        pages=pages,
    )

    batches, split = activities._split_documents([document])
    piece = next(piece for batch in batches for piece in batch if quote in piece.text)
    summary = ReportSummary(
        title="Bericht",
        overview="Übersicht",
        highlights=[
            KeyPoint(
                title="Beschluss",
                text="Finanzierung",
                citations=[SourceCitation(url=url, quote=quote, page=2)],
            )
        ],
    )

    cleaned, warnings = validate_summary_sources(summary, [piece])

    assert split
    assert piece.offset == activities.MODEL_BATCH_CHARACTERS
    assert len(cleaned.highlights) == 1
    assert cleaned.highlights[0].citations[0].page == 2
    assert not warnings


@pytest.mark.asyncio
async def test_summary_request_preserves_roles_and_omits_temperature(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    url = "https://ratsinfo.erlangen.de/vo0050.asp?__kvonr=1"
    summary = ReportSummary(
        title="Haushalt",
        overview="Die Vorlage enthält eine Finanzentscheidung.",
        key_points=[KeyPoint(title="Betrag", text="330.000 €", source_urls=[url])],
    )

    class FakeChat:
        kwargs: dict[str, object]

        def __init__(self) -> None:
            self.kwargs = {}

        async def complete_async(self, **kwargs: object) -> object:
            self.kwargs = kwargs
            return SimpleNamespace(
                choices=[
                    SimpleNamespace(
                        message=SimpleNamespace(
                            content=[
                                SimpleNamespace(
                                    type="think", thinking="Interne Überlegung"
                                ),
                                SimpleNamespace(
                                    type="text", text=summary.model_dump_json()
                                ),
                            ]
                        )
                    )
                ],
                usage=SimpleNamespace(prompt_tokens=123, completion_tokens=45),
            )

    chat = FakeChat()
    client = SimpleNamespace(chat=chat)
    monkeypatch.setattr(activities, "get_mistral_client", lambda: client)
    result = await activities.summarize_documents(
        SummarizeInput(
            title="Haushalt",
            documents=[
                SourceDocument(
                    id="source-1",
                    title="Vorlage",
                    url=url,
                    kind="html",
                    text="330.000 € für den Haushalt",
                )
            ],
        )
    )

    assert chat.kwargs["reasoning_effort"] == "low"
    assert "temperature" not in chat.kwargs
    response_format = chat.kwargs["response_format"]
    assert isinstance(response_format, dict)
    json_schema = response_format["json_schema"]
    assert json_schema["name"] == "BatchSummary"
    assert json_schema["schema"]["properties"]["key_points"]["maxItems"] == 1
    citation_schema = json_schema["schema"]["$defs"]["BatchCitation"]
    assert citation_schema["properties"]["quote"]["maxLength"] == 200
    messages = chat.kwargs["messages"]
    assert isinstance(messages, list)
    assert messages[0]["role"] == "system"
    assert messages[1]["role"] == "user"
    assert result.input_tokens == 123
    assert result.output_tokens == 45
    assert not result.tokens_estimated


async def test_invalid_pdf_has_a_clear_error() -> None:
    with pytest.raises(RuntimeError, match="PDF konnte nicht gelesen werden"):
        await extract_pdf_text(b"not-a-pdf")


@workflows.activity(name="ratsmonitor_import_documents")
async def fake_import(request: ReportRequest) -> ImportResult:
    return ImportResult(
        title="Haushalt und Stadtplanung",
        documents=[
            SourceDocument(
                id="source-1",
                title="Finanz- und Planungsvorlage",
                url=request.url,
                kind="html",
                text="330.000 € und ein neuer Bebauungsplan",
                finance_score=3,
                planning_score=3,
            )
        ],
    )


@workflows.activity(name="ratsmonitor_summarize_documents")
async def fake_summarize(input: SummarizeInput) -> SummaryResult:
    url = input.documents[0].url
    return SummaryResult(
        summary=ReportSummary(
            title="Finanzen und Planung",
            overview="Eine Finanz- und eine Planungsentscheidung.",
            key_points=[KeyPoint(title="Belegt", text="330.000 €", source_urls=[url])],
            map_locations=[
                MapLocationDraft(
                    title="Schulstraße",
                    street="Hedenusstraße",
                    description="Antrag auf eine Schulstraße",
                    status="antrag",
                    source_urls=[url],
                )
            ],
        ),
        input_tokens=100,
        output_tokens=50,
    )


@workflows.activity(name="ratsmonitor_geocode_map_locations")
async def fake_geocode(input: GeocodeInput) -> GeocodeResult:
    return GeocodeResult(
        locations=[
            MapLocation(
                **draft.model_dump(),
                latitude=49.5975559,
                longitude=10.9769011,
                geocode_status="found",
            )
            for draft in input.locations
        ]
    )


async def test_workflow_runs_end_to_end_with_fake_activities(
    temporal_env: object,
) -> None:
    async with create_test_worker(
        temporal_env,
        workflows=[RatsmonitorWorkflow],
        activities=[fake_import, fake_summarize, fake_geocode],
    ):
        handle = await temporal_env.client.start_workflow(
            WORKFLOW_NAME,
            {"url": "https://ratsinfo.erlangen.de/vo0050.asp?__kvonr=1"},
            id="test-ratsmonitor-workflow",
            task_queue="test-task-queue",
            execution_timeout=timedelta(seconds=10),
        )
        result = await asyncio.wait_for(handle.result(), timeout=15)
    assert result["title"] == "Haushalt und Stadtplanung"
    assert result["summary"]["title"] == "Finanzen und Planung"
    assert result["usage"]["input_tokens"] == 100
    assert result["sources"][0]["kind"] == "html"
    assert result["map_locations"][0]["street"] == "Hedenusstraße"
    assert result["map_locations"][0]["geocode_status"] == "found"
