import re
from datetime import date
from html.parser import HTMLParser
from urllib.parse import parse_qs, urlencode, urljoin, urlsplit

from pydantic import BaseModel, Field
from worker.ratsmonitor.models import MAX_HTML_BYTES
from worker.ratsmonitor.source import canonical_ratsinfo_url

_ORIGIN = "https://ratsinfo.erlangen.de"


class CalendarEvent(BaseModel):
    id: str
    title: str
    date: date
    time: str | None = None
    location: str | None = None
    url: str


class CalendarResponse(BaseModel):
    year: int
    month: int
    source_url: str
    events: list[CalendarEvent] = Field(default_factory=list, max_length=100)


def _space(value: str) -> str:
    return re.sub(r"\s+", " ", value.replace("\xa0", " ")).strip()


class _CalendarParser(HTMLParser):
    def __init__(self, base_url: str, year: int, month: int) -> None:
        super().__init__(convert_charrefs=True)
        self.base_url = base_url
        self.year = year
        self.month = month
        self.events: list[CalendarEvent] = []
        self._in_row = False
        self._in_meeting_cell = False
        self._capture_day = False
        self._day_parts: list[str] = []
        self._day: int | None = None
        self._href: str | None = None
        self._label_parts: list[str] = []
        self._links: list[tuple[str, str]] = []
        self._detail_parts: list[str] | None = None
        self._details: list[str] = []

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        attributes = dict(attrs)
        if tag == "tr":
            self._in_row = True
            self._day = None
            self._day_parts = []
        elif tag == "span" and self._in_row and self._day is None:
            if "weekday" in (attributes.get("class") or "").split():
                self._capture_day = True
                self._day_parts = []
        elif tag == "td" and self._in_row:
            if attributes.get("data-label") == "Sitzung":
                self._in_meeting_cell = True
                self._links = []
                self._details = []
        elif tag == "a" and self._in_meeting_cell:
            href = attributes.get("href")
            if href and "si0057.asp" in href and "__ksinr" in href:
                self._href = href
                self._label_parts = []
        elif tag == "li" and self._in_meeting_cell:
            self._detail_parts = []

    def handle_data(self, data: str) -> None:
        if self._capture_day:
            self._day_parts.append(data)
        if self._href is not None:
            self._label_parts.append(data)
        if self._detail_parts is not None:
            self._detail_parts.append(data)

    def handle_endtag(self, tag: str) -> None:
        if tag == "span" and self._capture_day:
            self._capture_day = False
            digits = "".join(self._day_parts).strip()
            if digits.isdigit():
                self._day = int(digits)
        elif tag == "a" and self._href is not None:
            self._links.append((self._href, _space("".join(self._label_parts))))
            self._href = None
            self._label_parts = []
        elif tag == "li" and self._detail_parts is not None:
            detail = _space("".join(self._detail_parts))
            if detail:
                self._details.append(detail)
            self._detail_parts = None
        elif tag == "td" and self._in_meeting_cell:
            self._finish_cell()
            self._in_meeting_cell = False
        elif tag == "tr":
            self._in_row = False
            self._day = None

    def _finish_cell(self) -> None:
        if self._day is None:
            return
        try:
            event_date = date(self.year, self.month, self._day)
        except ValueError:
            return
        time = next((detail for detail in self._details if "Uhr" in detail), None)
        location_parts = [detail for detail in self._details if detail != time]
        for href, label in self._links:
            url = canonical_ratsinfo_url(urljoin(self.base_url, href))
            query = parse_qs(urlsplit(url).query)
            identifiers = query.get("__ksinr", [])
            if not identifiers or not label:
                continue
            self.events.append(
                CalendarEvent(
                    id=identifiers[0],
                    title=label,
                    date=event_date,
                    time=time,
                    location=", ".join(location_parts) or None,
                    url=url,
                )
            )


def parse_calendar(
    html: str, base_url: str, year: int, month: int
) -> list[CalendarEvent]:
    parser = _CalendarParser(base_url, year, month)
    parser.feed(html)
    parser.close()
    return parser.events


async def fetch_calendar(year: int, month: int) -> CalendarResponse:
    import httpx

    date(year, month, 1)
    source_url = f"{_ORIGIN}/si0040.asp?{urlencode({'__cjahr': year, '__cmonat': month, '__canz': 1, '__cselect': 0})}"
    async with httpx.AsyncClient(
        base_url=_ORIGIN,
        timeout=30,
        follow_redirects=False,
        headers={"User-Agent": "ErlangenRatsmonitor/1.0"},
    ) as client:
        response = await client.get(source_url)
    if response.status_code != 200:
        raise RuntimeError(f"ratsinfo_calendar_http_{response.status_code}")
    if len(response.content) > MAX_HTML_BYTES:
        raise RuntimeError("ratsinfo_calendar_too_large")
    events = parse_calendar(response.text, source_url, year, month)
    unique_events = {
        event.id: event for event in events if event.title.casefold() == "stadtrat"
    }
    return CalendarResponse(
        year=year,
        month=month,
        source_url=source_url,
        events=sorted(unique_events.values(), key=lambda event: event.date),
    )
