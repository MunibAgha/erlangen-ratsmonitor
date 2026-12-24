from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Query
from mistralai.client import Mistral

from api.ratsmonitor_calendar import CalendarResponse, fetch_calendar
from api.routers.api.v1 import require_caller

router = APIRouter()
CallerClient = Annotated[Mistral, Depends(require_caller)]


@router.get("", operation_id="get_ratsmonitor_calendar")
async def get_ratsmonitor_calendar(
    year: Annotated[int, Query(ge=2_000, le=2_100)],
    month: Annotated[int, Query(ge=1, le=12)],
    client: CallerClient,
) -> CalendarResponse:
    try:
        return await fetch_calendar(year, month)
    except (RuntimeError, ValueError):
        raise HTTPException(
            status_code=502,
            detail="Der Stadtratskalender konnte nicht aus Ratsinfo geladen werden.",
        ) from None
