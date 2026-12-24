from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException
from mistralai.client import Mistral
from worker.ratsmonitor.models import ReportRequest

from api.ratsmonitor import ReportResponse, create_report, list_reports, to_response
from api.routers.api.v1 import require_caller

router = APIRouter()
CallerClient = Annotated[Mistral, Depends(require_caller)]


@router.get("", operation_id="list_ratsmonitor_reports")
async def list_ratsmonitor_reports(client: CallerClient) -> list[ReportResponse]:
    rows = await list_reports()
    return [to_response(row) for row in rows]


@router.post("", operation_id="create_ratsmonitor_report", status_code=202)
async def create_ratsmonitor_report(
    request: ReportRequest, client: CallerClient
) -> ReportResponse:
    try:
        row = await create_report(request, client)
    except RuntimeError:
        raise HTTPException(
            status_code=502,
            detail="Der Workflow konnte nicht gestartet werden. Bitte melde dich erneut an.",
        ) from None
    return to_response(row)
