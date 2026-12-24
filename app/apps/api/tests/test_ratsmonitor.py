from types import SimpleNamespace
from typing import Self, cast

import pytest
from api.ratsmonitor import _completed_result, get_report, to_response
from db.models.ratsmonitor import ReportRow
from mistralai.client import Mistral
from mistralai_capabilities.fastapi.routing import anonymous_paths
from pydantic import ValidationError
from worker.ratsmonitor.models import (
    KeyPoint,
    ReportRequest,
    ReportResult,
    ReportSummary,
    SourceMetadata,
    TokenUsage,
)


def _result() -> ReportResult:
    url = "https://ratsinfo.erlangen.de/vo0050.asp?__kvonr=1"
    return ReportResult(
        request_url=url,
        title="Finanzvorlage",
        summary=ReportSummary(
            title="Finanzvorlage",
            overview="Übersicht",
            key_points=[KeyPoint(title="Mittel", text="330.000 €", source_urls=[url])],
        ),
        sources=[
            SourceMetadata(
                id="source-1",
                title="Finanzvorlage",
                url=url,
                kind="html",
                finance_score=3,
                planning_score=0,
                truncated=False,
            )
        ],
        usage=TokenUsage(input_tokens=100, output_tokens=50),
    )


def test_response_contains_typed_result_instead_of_raw_json() -> None:
    result = _result()
    row = ReportRow(
        id="report-1",
        source_url=result.request_url,
        status="completed",
        result_json=result.model_dump_json(),
        input_tokens=100,
        output_tokens=50,
    )
    response = to_response(row)
    assert response.result == result
    assert not hasattr(response, "result_json")


def test_completed_result_accepts_json() -> None:
    result = _result()
    assert _completed_result(result.model_dump_json()) == result
    assert _completed_result(result.model_dump()) == result


def test_report_routes_require_a_caller() -> None:
    assert anonymous_paths("api.routers.api.v1") == frozenset()


def test_report_request_rejects_an_external_host() -> None:
    with pytest.raises(ValidationError):
        ReportRequest(url="https://example.com/info.asp")


class _Session:
    def __init__(self, row: ReportRow) -> None:
        self.row = row
        self.committed = False

    async def __aenter__(self) -> Self:
        return self

    async def __aexit__(self, *args: object) -> None:
        return None

    async def get(self, model: object, report_id: str) -> ReportRow:
        return self.row

    async def commit(self) -> None:
        self.committed = True

    async def refresh(self, row: ReportRow) -> None:
        return None


class _Executions:
    def __init__(self, result: ReportResult) -> None:
        self.result = result

    async def get_workflow_execution_async(self, execution_id: str) -> object:
        return SimpleNamespace(status="COMPLETED", result=self.result.model_dump())


@pytest.mark.asyncio
async def test_completed_execution_is_validated_and_stored(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    result = _result()
    row = ReportRow(
        id="report-1",
        source_url=result.request_url,
        status="running",
        execution_id="execution-1",
    )
    session = _Session(row)
    monkeypatch.setattr("api.ratsmonitor.get_session_maker", lambda: lambda: session)
    client = SimpleNamespace(workflows=SimpleNamespace(executions=_Executions(result)))
    stored = await get_report("report-1", cast(Mistral, client))
    assert stored is not None
    assert stored.status == "completed"
    assert stored.input_tokens == 100
    assert stored.output_tokens == 50
    assert stored.result_json == result.model_dump_json()
    assert session.committed
