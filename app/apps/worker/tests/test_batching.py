import asyncio
from types import SimpleNamespace

import httpx2
import mistralai.workflows as workflows
import pytest
from pydantic import ValidationError
from worker.ratsmonitor import activities
from worker.ratsmonitor.cache import summary_cache_key
from worker.ratsmonitor.models import (
    BatchSummary,
    KeyPoint,
    MapLocationDraft,
    ReportSummary,
    SourceDocument,
    SummarizeInput,
    SummaryResult,
)


@pytest.fixture(autouse=True)
def disable_summary_cache(monkeypatch: pytest.MonkeyPatch) -> None:
    async def no_cache(*args: object) -> None:
        return None

    async def no_store(*args: object) -> None:
        return None

    monkeypatch.setattr(activities, "get_cached_summary", no_cache)
    monkeypatch.setattr(activities, "store_cached_summary", no_store)


def make_document(identifier: str, characters: int) -> SourceDocument:
    pattern = f"{identifier}-"
    text = (pattern * (characters // len(pattern) + 1))[:characters]
    return SourceDocument(
        id=identifier,
        title=identifier,
        url=f"https://ratsinfo.erlangen.de/vo0050.asp?__kvonr={identifier}",
        kind="html",
        text=text,
    )


def make_result(title: str, input_tokens: int, output_tokens: int) -> SummaryResult:
    url = "https://ratsinfo.erlangen.de/vo0050.asp?__kvonr=1"
    return SummaryResult(
        summary=ReportSummary(
            title=title,
            overview=f"Übersicht {title}",
            key_points=[KeyPoint(title="Punkt", text="Text", source_urls=[url])],
            map_locations=[
                MapLocationDraft(
                    title="Schulstraße",
                    street="Hedenusstraße",
                    description="Antrag auf eine Schulstraße",
                    source_urls=[url],
                )
            ],
            warnings=["Warnung"],
        ),
        input_tokens=input_tokens,
        output_tokens=output_tokens,
        warnings=["Warnung"],
    )


def test_split_documents_preserves_all_text_and_limits_batches() -> None:
    documents = [
        make_document("a", 10_000),
        make_document("b", 10_000),
        make_document("c", 32_000),
    ]

    batches, split = activities._split_documents(documents)

    assert split
    assert len(batches) == 7
    assert [sum(len(document.text) for document in batch) for batch in batches] == [
        8_000,
        8_000,
        8_000,
        8_000,
        8_000,
        8_000,
        4_000,
    ]
    for original in documents:
        reconstructed = "".join(
            document.text
            for batch in batches
            for document in batch
            if document.id == original.id
        )
        assert reconstructed == original.text
        for batch in batches:
            for piece in batch:
                if piece.id == original.id:
                    assert (
                        piece.text
                        == original.text[piece.offset : piece.offset + len(piece.text)]
                    )


def test_split_documents_fills_reported_meeting_batches() -> None:
    lengths = [
        3_056,
        4_881,
        4_181,
        3_426,
        2_071,
        4_128,
        9_496,
        5_568,
        5_331,
        1_662,
        2_226,
        0,
        19_167,
        5_118,
    ]
    documents = [
        make_document(f"source-{index}", length)
        for index, length in enumerate(lengths, start=1)
    ]

    batches, split = activities._split_documents(documents)

    assert split
    assert sum(lengths) == 70_311
    assert len(batches) == 9
    assert [sum(len(document.text) for document in batch) for batch in batches] == [
        *([8_000] * 8),
        6_311,
    ]


def test_combine_results_deduplicates_and_aggregates_usage() -> None:
    input = SummarizeInput(title="Sitzung", documents=[], warnings=["Import"])
    results = [
        make_result("Erster", 100, 50),
        make_result("Zweiter", 60, 40),
    ]

    combined = activities._combine_results(input, results, split_long_document=True)

    assert combined.input_tokens == 160
    assert combined.output_tokens == 90
    assert len(combined.summary.key_points) == 1
    assert len(combined.summary.map_locations) == 1
    assert combined.summary.overview == "Übersicht Erster Übersicht Zweiter"
    assert combined.warnings.count("Import") == 1
    assert any("Textblöcke" in warning for warning in combined.warnings)


def test_combine_results_selects_four_structured_highlights() -> None:
    results = [make_result(f"Block {index}", 100, 50) for index in range(3)]
    for index, result in enumerate(results):
        result.summary.highlights = [
            KeyPoint(
                title=f"Highlight {index}-1",
                text="Haushalt und Bebauungsplan mit 330.000 €",
                source_urls=["https://ratsinfo.erlangen.de/vo0050.asp?__kvonr=1"],
            ),
            KeyPoint(
                title=f"Highlight {index}-2",
                text="Der Ausschuss beschließt die Vorlage",
                source_urls=["https://ratsinfo.erlangen.de/vo0050.asp?__kvonr=1"],
            ),
        ]

    combined = activities._combine_results(
        SummarizeInput(title="Sitzung", documents=[]), results, False
    )

    assert len(combined.summary.highlights) == 4
    assert (
        combined.summary.highlights[0].text
        == "Haushalt und Bebauungsplan mit 330.000 €"
    )
    assert activities._highlight_score(
        KeyPoint(title="Beschluss", text="Der Ausschuss beschließt die Vorlage")
    ) > activities._highlight_score(
        KeyPoint(title="Information", text="Allgemeine Information")
    )


@pytest.mark.asyncio
async def test_summarize_documents_runs_sequential_batches(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    calls: list[tuple[int, str]] = []

    async def fake_batch(
        input: SummarizeInput,
        documents: list[SourceDocument],
        max_tokens: int,
    ) -> SummaryResult:
        calls.append((max_tokens, documents[0].id))
        return make_result(f"Block {len(calls)}", 100, 50)

    monkeypatch.setattr(activities, "_summarize_batch", fake_batch)
    input = SummarizeInput(
        title="Sitzung",
        documents=[make_document("a", 5_000), make_document("b", 5_000)],
        warnings=["Import"],
    )

    result = await activities.summarize_documents(input)

    assert calls == [(8_000, "a"), (8_000, "b")]
    assert result.input_tokens == 200
    assert result.output_tokens == 100
    assert result.summary.title == "Block 1"
    assert len(result.summary.key_points) == 1
    assert result.warnings.count("Import") == 1


@pytest.mark.asyncio
async def test_summarize_documents_reuses_unused_output_budget(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    required_output = [6_000] * 8 + [500] * 3
    calls: list[tuple[int, int]] = []

    async def fake_batch(
        input: SummarizeInput,
        documents: list[SourceDocument],
        max_tokens: int,
    ) -> SummaryResult:
        index = len(calls)
        required = required_output[index]
        calls.append((max_tokens, required))
        if max_tokens < required:
            raise workflows.WorkflowError(
                "ratsmonitor_batch_output_truncated", non_retryable=True
            )
        return make_result(f"Block {index + 1}", 100, required)

    monkeypatch.setattr(activities, "_summarize_batch", fake_batch)
    input = SummarizeInput(
        title="Sitzung",
        documents=[make_document(str(index), 8_000) for index in range(11)],
    )

    result = await activities.summarize_documents(input)

    assert len(calls) == 11
    assert all(max_tokens >= required for max_tokens, required in calls)
    assert calls[0][0] == 8_000
    assert calls[-1][0] == 1_000
    assert result.output_tokens == 49_500


@pytest.mark.asyncio
async def test_output_budget_is_not_exceeded(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    calls: list[int] = []

    async def fake_batch(
        input: SummarizeInput,
        documents: list[SourceDocument],
        max_tokens: int,
    ) -> SummaryResult:
        calls.append(max_tokens)
        return make_result("Block", 100, max_tokens)

    monkeypatch.setattr(activities, "_summarize_batch", fake_batch)
    input = SummarizeInput(
        title="Sitzung",
        documents=[make_document(str(index), 8_000) for index in range(8)],
    )

    with pytest.raises(workflows.WorkflowError) as caught:
        await activities.summarize_documents(input)

    assert "ratsmonitor_output_token_budget_exceeded" in str(caught.value)
    assert calls == [8_000, 8_000, 8_000, 8_000, 8_000, 8_000, 2_000]


@pytest.mark.asyncio
async def test_input_budget_is_checked_before_model_call(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(activities, "INPUT_TOKEN_BUDGET", 100)

    async def fail_batch(*args: object) -> SummaryResult:
        raise AssertionError("Der Modellaufruf darf nicht starten")

    monkeypatch.setattr(activities, "_summarize_batch", fail_batch)
    with pytest.raises(workflows.WorkflowError):
        await activities.summarize_documents(
            SummarizeInput(
                title="Sitzung",
                documents=[make_document("a", 10)],
            )
        )


@pytest.mark.asyncio
async def test_truncated_batch_output_has_a_clear_error(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    class Chat:
        async def complete_async(self, **kwargs: object) -> object:
            return SimpleNamespace(
                choices=[
                    SimpleNamespace(
                        finish_reason="length",
                        message=SimpleNamespace(content="{"),
                    )
                ],
                usage={
                    "prompt_tokens": 10,
                    "completion_tokens": 20,
                    "completion_tokens_details": {"reasoning_tokens": 15},
                },
            )

    monkeypatch.setattr(
        activities,
        "get_mistral_client",
        lambda: SimpleNamespace(chat=Chat()),
    )
    with pytest.raises(workflows.WorkflowError) as caught:
        await activities._summarize_batch(
            SummarizeInput(title="Sitzung", documents=[]),
            [make_document("a", 10)],
            1_000,
        )
    message = str(caught.value)
    assert "ratsmonitor_batch_output_truncated" in message
    assert "max_tokens=1000" in message
    assert "input_tokens=10" in message
    assert "output_tokens=20" in message
    assert "reasoning_tokens=15" in message


@pytest.mark.asyncio
async def test_model_request_timeout_has_a_clear_error(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(activities, "MODEL_REQUEST_TIMEOUT_SECONDS", 0.001)

    class Chat:
        async def complete_async(self, **kwargs: object) -> object:
            await asyncio.sleep(1)
            raise AssertionError("Der Timeout muss den Modellaufruf abbrechen")

    monkeypatch.setattr(
        activities,
        "get_mistral_client",
        lambda: SimpleNamespace(chat=Chat()),
    )

    with pytest.raises(workflows.WorkflowError) as caught:
        await activities._summarize_batch(
            SummarizeInput(title="Sitzung", documents=[]),
            [make_document("a", 10)],
            1_000,
        )

    assert "ratsmonitor_model_request_timeout after 0.001s" in str(caught.value)


@pytest.mark.asyncio
async def test_model_network_error_has_a_clear_error(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    class Chat:
        async def complete_async(self, **kwargs: object) -> object:
            raise httpx2.ReadError("Verbindung abgebrochen")

    monkeypatch.setattr(
        activities,
        "get_mistral_client",
        lambda: SimpleNamespace(chat=Chat()),
    )

    with pytest.raises(workflows.WorkflowError) as caught:
        await activities._summarize_batch(
            SummarizeInput(title="Sitzung", documents=[]),
            [make_document("a", 10)],
            1_000,
        )

    assert "ratsmonitor_model_network_error: ReadError" in str(caught.value)


def test_batch_summary_rejects_excessive_model_output() -> None:
    point = {"title": "Punkt", "text": "Text", "source_urls": [], "citations": []}
    with pytest.raises(ValidationError):
        BatchSummary.model_validate(
            {
                "title": "Sitzung",
                "overview": "Übersicht",
                "key_points": [point, point],
            }
        )

    with pytest.raises(ValidationError):
        BatchSummary.model_validate(
            {
                "title": "Sitzung",
                "overview": "Übersicht",
                "highlights": [
                    {
                        **point,
                        "citations": [
                            {
                                "url": "https://ratsinfo.erlangen.de/vo0050.asp?__kvonr=1",
                                "quote": "x" * 201,
                            }
                        ],
                    }
                ],
            }
        )


def test_summary_cache_key_is_deterministic_and_content_sensitive() -> None:
    payload = [
        {"url": "https://ratsinfo.erlangen.de/vo0050.asp?__kvonr=1", "text": "A"}
    ]
    first = summary_cache_key("Sitzung", [], payload, "Prompt")
    second = summary_cache_key("Sitzung", [], payload, "Prompt")
    changed_text = summary_cache_key(
        "Sitzung", [], [{**payload[0], "text": "B"}], "Prompt"
    )

    assert first == second
    assert first[0] != changed_text[0]
    assert first[1] != changed_text[1]


@pytest.mark.asyncio
async def test_cache_hit_has_no_new_token_usage(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    cached = make_result("Cache", 123, 45)

    async def get_cache(key: str) -> SummaryResult:
        return cached

    def fail_client() -> None:
        raise AssertionError("Bei einem Cache-Treffer darf kein Modellaufruf starten")

    monkeypatch.setattr(activities, "get_cached_summary", get_cache)
    monkeypatch.setattr(activities, "get_mistral_client", fail_client)

    result = await activities._summarize_batch(
        SummarizeInput(title="Sitzung", documents=[]),
        [make_document("a", 10)],
        1_000,
    )

    assert result.input_tokens == 0
    assert result.output_tokens == 0
    assert result.cache_hit is True
    assert result.cache_hits == 1
    assert result.cached_input_tokens == 123
    assert result.cached_output_tokens == 45


def fake_model_client(summary: ReportSummary) -> SimpleNamespace:
    class Chat:
        async def complete_async(self, **kwargs: object) -> object:
            return SimpleNamespace(
                choices=[
                    SimpleNamespace(
                        finish_reason="stop",
                        message=SimpleNamespace(content=summary.model_dump_json()),
                    )
                ],
                usage=SimpleNamespace(prompt_tokens=123, completion_tokens=45),
            )

    return SimpleNamespace(chat=Chat())


@pytest.mark.asyncio
async def test_cache_key_ignores_request_cap(monkeypatch: pytest.MonkeyPatch) -> None:
    keys: list[str] = []

    async def get_cache(key: str) -> None:
        keys.append(key)

    monkeypatch.setattr(activities, "get_cached_summary", get_cache)
    monkeypatch.setattr(
        activities,
        "get_mistral_client",
        lambda: fake_model_client(ReportSummary(title="Neu", overview="Übersicht")),
    )
    input = SummarizeInput(title="Sitzung", documents=[])
    document = make_document("a", 10)

    await activities._summarize_batch(input, [document], 1_000)
    await activities._summarize_batch(input, [document], 2_000)

    assert len(keys) == 2
    assert keys[0] == keys[1]


@pytest.mark.asyncio
async def test_successful_batch_is_stored_in_cache(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    summary = ReportSummary(title="Neu", overview="Kurze Übersicht")
    stored: list[tuple[str, str, SummaryResult]] = []

    async def store(key: str, content_hash: str, result: SummaryResult) -> None:
        stored.append((key, content_hash, result))

    monkeypatch.setattr(
        activities, "get_mistral_client", lambda: fake_model_client(summary)
    )
    monkeypatch.setattr(activities, "store_cached_summary", store)

    result = await activities._summarize_batch(
        SummarizeInput(title="Sitzung", documents=[]),
        [make_document("a", 10)],
        1_000,
    )

    assert result.input_tokens == 123
    assert result.output_tokens == 45
    assert len(stored) == 1
    assert stored[0][2].cache_hit is False
    assert stored[0][2].input_tokens == 123


@pytest.mark.asyncio
async def test_cache_read_failure_preserves_model_summary(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    summary = ReportSummary(title="Neu", overview="Kurze Übersicht")

    async def fail_read(key: str) -> None:
        raise RuntimeError("Cache nicht erreichbar")

    monkeypatch.setattr(activities, "get_cached_summary", fail_read)
    monkeypatch.setattr(
        activities, "get_mistral_client", lambda: fake_model_client(summary)
    )

    result = await activities._summarize_batch(
        SummarizeInput(title="Sitzung", documents=[]),
        [make_document("a", 10)],
        1_000,
    )

    assert result.summary.title == "Neu"
    assert result.input_tokens == 123
    assert result.output_tokens == 45
    assert any("ohne Cache" in warning for warning in result.warnings)


@pytest.mark.asyncio
async def test_cache_write_failure_preserves_model_summary(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    summary = ReportSummary(title="Neu", overview="Kurze Übersicht")

    async def fail_write(key: str, content_hash: str, result: SummaryResult) -> None:
        raise RuntimeError("Cache nicht erreichbar")

    monkeypatch.setattr(activities, "store_cached_summary", fail_write)
    monkeypatch.setattr(
        activities, "get_mistral_client", lambda: fake_model_client(summary)
    )

    result = await activities._summarize_batch(
        SummarizeInput(title="Sitzung", documents=[]),
        [make_document("a", 10)],
        1_000,
    )

    assert result.summary.title == "Neu"
    assert result.input_tokens == 123
    assert result.output_tokens == 45
    assert any(
        "konnte nicht im Dokument-Cache" in warning for warning in result.warnings
    )
