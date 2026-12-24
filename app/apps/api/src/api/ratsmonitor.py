from datetime import UTC, datetime
from uuid import uuid4

from db.engine import get_session_maker
from db.models.ratsmonitor import ReportRow
from env.workflows import env as workflow_env
from mistralai.client import Mistral
from pydantic import BaseModel
from sqlalchemy import desc
from sqlmodel import select
from worker.ratsmonitor.models import WORKFLOW_NAME, ReportRequest, ReportResult


class ReportResponse(BaseModel):
    id: str
    source_url: str
    status: str
    title: str | None = None
    execution_id: str | None = None
    error: str | None = None
    input_tokens: int
    output_tokens: int
    tokens_estimated: bool
    omitted_documents: int
    created_at: datetime
    updated_at: datetime
    result: ReportResult | None = None


def to_response(row: ReportRow) -> ReportResponse:
    result = (
        ReportResult.model_validate_json(row.result_json) if row.result_json else None
    )
    return ReportResponse(
        id=row.id,
        source_url=row.source_url,
        status=row.status,
        title=row.title,
        execution_id=row.execution_id,
        error=row.error,
        input_tokens=row.input_tokens,
        output_tokens=row.output_tokens,
        tokens_estimated=row.tokens_estimated,
        omitted_documents=row.omitted_documents,
        created_at=row.created_at,
        updated_at=row.updated_at,
        result=result,
    )


async def list_reports() -> list[ReportRow]:
    async with get_session_maker()() as session:
        result = await session.execute(select(ReportRow).order_by(desc("created_at")))
        return list(result.scalars().all())


async def create_report(request: ReportRequest, client: Mistral) -> ReportRow:
    report_id = str(uuid4())
    row = ReportRow(id=report_id, source_url=request.url)
    async with get_session_maker()() as session:
        session.add(row)
        await session.commit()
        await session.refresh(row)
    try:
        execution = await client.workflows.execute_workflow_async(
            workflow_identifier=WORKFLOW_NAME,
            input=request.model_dump(mode="json"),
            execution_id=report_id,
            deployment_name=workflow_env.deployment_name,
        )
    except Exception as error:
        async with get_session_maker()() as session:
            stored = await session.get(ReportRow, report_id)
            if stored:
                stored.status = "failed"
                stored.error = "Der Workflow konnte nicht gestartet werden."
                stored.updated_at = datetime.now(UTC)
                await session.commit()
        raise RuntimeError("workflow_start_failed") from error
    async with get_session_maker()() as session:
        stored = await session.get(ReportRow, report_id)
        if stored:
            stored.execution_id = getattr(execution, "execution_id", report_id)
            stored.status = "running"
            stored.updated_at = datetime.now(UTC)
            await session.commit()
            await session.refresh(stored)
            return stored
    return row


def _completed_result(value: object) -> ReportResult:
    if isinstance(value, ReportResult):
        return value
    if isinstance(value, str):
        return ReportResult.model_validate_json(value)
    if isinstance(value, BaseModel):
        return ReportResult.model_validate(value.model_dump())
    return ReportResult.model_validate(value)


async def get_report(report_id: str, client: Mistral) -> ReportRow | None:
    async with get_session_maker()() as session:
        row = await session.get(ReportRow, report_id)
        if row is None:
            return None
        if row.status not in {"queued", "running"} or not row.execution_id:
            return row
        execution = await client.workflows.executions.get_workflow_execution_async(
            execution_id=row.execution_id
        )
        raw_status = getattr(execution.status, "value", execution.status)
        status = str(raw_status).upper()
        if status == "COMPLETED":
            result = _completed_result(execution.result)
            row.result_json = result.model_dump_json()
            row.title = result.summary.title or result.title
            row.input_tokens = result.usage.input_tokens
            row.output_tokens = result.usage.output_tokens
            row.tokens_estimated = result.usage.tokens_estimated
            row.omitted_documents = result.omitted_documents
            row.status = "completed"
            row.error = None
        elif status in {"FAILED", "CANCELED", "TERMINATED", "TIMED_OUT"}:
            row.status = "failed"
            row.error = "Die Verarbeitung wurde nicht abgeschlossen."
        else:
            row.status = "running"
        row.updated_at = datetime.now(UTC)
        await session.commit()
        await session.refresh(row)
        return row
