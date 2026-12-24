from types import SimpleNamespace

import mistralai.workflows as workflows
import pytest
from worker.ratsmonitor import activities
from worker.ratsmonitor.models import (
    KeyPoint,
    MapLocationDraft,
    ReportSummary,
    SourceDocument,
    SummarizeInput,
    SummaryResult,
)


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
    assert len(batches) == 8
    assert all(
        sum(len(document.text) for document in batch)
        <= activities.MODEL_BATCH_CHARACTERS
        for batch in batches
    )
    for original in documents:
        reconstructed = "".join(
            document.text
            for batch in batches
            for document in batch
            if document.id == original.id
        )
        assert reconstructed == original.text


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


@pytest.mark.asyncio
async def test_summarize_documents_runs_sequential_batches(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    calls: list[tuple[int, int, int]] = []

    async def fake_batch(
        input: SummarizeInput,
        documents: list[SourceDocument],
        max_tokens: int,
        batch_index: int,
        batch_count: int,
    ) -> SummaryResult:
        calls.append((max_tokens, batch_index, batch_count))
        return make_result(f"Block {batch_index}", 100, 50)

    monkeypatch.setattr(activities, "_summarize_batch", fake_batch)
    input = SummarizeInput(
        title="Sitzung",
        documents=[make_document("a", 5_000), make_document("b", 5_000)],
        warnings=["Import"],
    )

    result = await activities.summarize_documents(input)

    assert calls == [(25_000, 1, 2), (49_950, 2, 2)]
    assert result.input_tokens == 200
    assert result.output_tokens == 100
    assert result.summary.title == "Block 1"
    assert len(result.summary.key_points) == 1
    assert result.warnings.count("Import") == 1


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
                usage=SimpleNamespace(prompt_tokens=10, completion_tokens=20),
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
            1,
            1,
        )
    assert "ratsmonitor_batch_output_truncated" in str(caught.value)
