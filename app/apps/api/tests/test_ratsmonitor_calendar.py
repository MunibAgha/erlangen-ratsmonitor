from datetime import date
from types import SimpleNamespace
from typing import Self

import httpx
import pytest
from api.ratsmonitor_calendar import fetch_calendar, parse_calendar

CALENDAR_HTML = """
<html><body><table>
<tr><td><span class="weekday">8</span></td><td data-label="Sitzung">
<a href="si0057.asp?__ksinr=2115655">Umwelt-, Verkehrs- und Planungsausschuss</a>
<ul><li>16:30-17:50&nbsp;Uhr</li><li>Ratssaal, Rathaus</li></ul>
</td></tr>
<tr><td><span class="weekday">10</span></td><td data-label="Sitzung">
<a href="si0057.asp?__ksinr=2115656">Stadtrat</a>
<ul><li>16:30-17:20&nbsp;Uhr</li><li>Ratssaal, Rathaus</li></ul>
</td></tr>
<tr><td><span class="weekday">11</span></td><td data-label="Sitzung">
<a href="https://evil.example/2115657">Stadtrat</a>
</td></tr>
</table></body></html>
"""


def test_calendar_parser_assigns_date_time_location_and_source() -> None:
    events = parse_calendar(
        CALENDAR_HTML,
        "https://ratsinfo.erlangen.de/si0040.asp?__cjahr=2026&__cmonat=12",
        2026,
        12,
    )

    assert len(events) == 2
    uvpa, council = events
    assert uvpa.id == "2115655"
    assert uvpa.date == date(2026, 12, 8)
    assert uvpa.time == "16:30-17:50 Uhr"
    assert uvpa.location == "Ratssaal, Rathaus"
    assert council.id == "2115656"
    assert council.date == date(2026, 12, 10)
    assert council.url == "https://ratsinfo.erlangen.de/si0057.asp?__ksinr=2115656"


@pytest.mark.asyncio
async def test_fetch_calendar_filters_stadtrat(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    class Client:
        async def __aenter__(self) -> Self:
            return self

        async def __aexit__(self, *args: object) -> None:
            return None

        async def get(self, url: str) -> object:
            return SimpleNamespace(
                status_code=200,
                text=CALENDAR_HTML,
                content=CALENDAR_HTML.encode(),
            )

    monkeypatch.setattr(httpx, "AsyncClient", lambda **kwargs: Client())
    result = await fetch_calendar(2026, 12)

    assert len(result.events) == 1
    assert result.events[0].title == "Stadtrat"
    assert result.events[0].date == date(2026, 12, 10)
    assert "__cjahr=2026" in result.source_url
    assert "__cmonat=12" in result.source_url


@pytest.mark.asyncio
async def test_fetch_calendar_rejects_invalid_month_and_http_error(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    with pytest.raises(ValueError):
        await fetch_calendar(2026, 13)

    class Client:
        async def __aenter__(self) -> Self:
            return self

        async def __aexit__(self, *args: object) -> None:
            return None

        async def get(self, url: str) -> object:
            return SimpleNamespace(status_code=503, content=b"")

    monkeypatch.setattr(httpx, "AsyncClient", lambda **kwargs: Client())
    with pytest.raises(RuntimeError, match="ratsinfo_calendar_http_503"):
        await fetch_calendar(2026, 12)
