from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Path
from mistralai.client import Mistral

from api.ratsmonitor import ReportResponse, get_report, to_response
from api.routers.api.v1 import require_caller

router = APIRouter()
CallerClient = Annotated[Mistral, Depends(require_caller)]


@router.get("", operation_id="get_ratsmonitor_report")
async def get_ratsmonitor_report(
    report_id: Annotated[str, Path(min_length=1, max_length=36)],
    client: CallerClient,
) -> ReportResponse:
    row = await get_report(report_id, client)
    if row is None:
        raise HTTPException(status_code=404, detail="Bericht nicht gefunden.")
    return to_response(row)
