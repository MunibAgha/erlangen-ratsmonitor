from collections.abc import Callable
from datetime import UTC, datetime, timedelta
from typing import Self

import httpx
import pytest
from db.models.ratsmonitor import GeocodeRow
from worker.ratsmonitor import geocoding
from worker.ratsmonitor.models import GeocodeInput, MapLocationDraft


class FakeResponse:
    def __init__(self, payload: object, status_code: int = 200) -> None:
        self.payload = payload
        self.status_code = status_code

    def json(self) -> object:
        return self.payload


class FakeClient:
    def __init__(self, handler: Callable[[dict[str, object]], FakeResponse]) -> None:
        self.handler = handler
        self.requests: list[tuple[str, dict[str, object]]] = []

    async def __aenter__(self) -> Self:
        return self

    async def __aexit__(self, *args: object) -> None:
        return None

    async def get(self, url: str, params: dict[str, object]) -> FakeResponse:
        self.requests.append((url, params))
        return self.handler(params)


def make_payload(
    name: str, longitude: float, latitude: float, country: str = "DE"
) -> dict[str, object]:
    return {
        "features": [
            {
                "properties": {
                    "name": name,
                    "city": "Erlangen",
                    "countrycode": country,
                },
                "geometry": {
                    "type": "Point",
                    "coordinates": [longitude, latitude],
                },
            }
        ]
    }


def make_draft(street: str, title: str = "Thema") -> MapLocationDraft:
    return MapLocationDraft(
        title=title,
        street=street,
        description="Belegte Maßnahme",
        source_urls=["https://ratsinfo.erlangen.de/vo0050.asp?__kvonr=1"],
    )


def install_fakes(
    monkeypatch: pytest.MonkeyPatch,
    client: FakeClient,
    store: dict[str, GeocodeRow],
) -> None:
    monkeypatch.setattr(httpx, "AsyncClient", lambda **kwargs: client)

    async def fake_get(query: str) -> GeocodeRow | None:
        return store.get(query)

    async def fake_set(row: GeocodeRow) -> None:
        store[row.query] = row

    async def fake_sleep(delay: float) -> None:
        return None

    monkeypatch.setattr(geocoding, "_cache_get", fake_get)
    monkeypatch.setattr(geocoding, "_cache_set", fake_set)
    monkeypatch.setattr(geocoding.asyncio, "sleep", fake_sleep)


def test_feature_matching_requires_exact_name_and_erlangen() -> None:
    assert (
        geocoding._match_feature(
            make_payload("Hedenusstraße", 10.9769011, 49.5975559), "Hedenusstraße"
        )
        is not None
    )
    assert (
        geocoding._match_feature(
            make_payload("Andersstraße", 10.9769011, 49.5975559), "Hedenusstraße"
        )
        is None
    )
    assert (
        geocoding._match_feature(
            make_payload("Großparkplatz", 10.8833816, 49.5669972), "Großparkplatz"
        )
        is None
    )
    assert (
        geocoding._match_feature(
            make_payload("Hedenusstraße", 10.9769011, 49.5975559, "FR"),
            "Hedenusstraße",
        )
        is None
    )


def test_erlangen_bounds_are_inclusive() -> None:
    assert geocoding.in_erlangen(10.90, 49.48)
    assert geocoding.in_erlangen(11.15, 49.65)
    assert not geocoding.in_erlangen(10.89, 49.48)
    assert not geocoding.in_erlangen(10.90, 49.66)


def test_cache_valid_expires_after_thirty_days() -> None:
    row = GeocodeRow(query="hedenusstrasse", status="unresolved")
    assert geocoding._cache_valid(row)
    row.updated_at = datetime.now(UTC) - timedelta(days=31)
    assert not geocoding._cache_valid(row)


@pytest.mark.asyncio
async def test_positive_cache_and_duplicate_streets_save_requests(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    store: dict[str, GeocodeRow] = {}
    client = FakeClient(
        lambda params: FakeResponse(
            make_payload("Hedenusstraße", 10.9769011, 49.5975559)
        )
    )
    install_fakes(monkeypatch, client, store)
    input = GeocodeInput(
        locations=[
            make_draft("Hedenusstraße", "Schulstraße"),
            make_draft("Hedenusstraße", "Verkehrsberuhigung"),
        ]
    )

    first = await geocoding.geocode_locations(input)
    second = await geocoding.geocode_locations(
        GeocodeInput(locations=[make_draft("Hedenusstraße")])
    )

    assert len(client.requests) == 1
    assert [location.geocode_status for location in first.locations] == [
        "found",
        "found",
    ]
    assert first.locations[0].title == "Schulstraße"
    assert first.locations[1].title == "Verkehrsberuhigung"
    assert second.locations[0].latitude == 49.5975559
    assert store[geocoding.normalize_place("Hedenusstraße")].status == "found"


@pytest.mark.asyncio
async def test_negative_cache_prevents_wrong_city_marker(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    store: dict[str, GeocodeRow] = {}
    client = FakeClient(
        lambda params: FakeResponse(
            make_payload("Großparkplatz", 10.8833816, 49.5669972)
        )
    )
    install_fakes(monkeypatch, client, store)
    input = GeocodeInput(locations=[make_draft("Großparkplatz")])

    first = await geocoding.geocode_locations(input)
    second = await geocoding.geocode_locations(input)

    assert len(client.requests) == 1
    assert first.locations[0].geocode_status == "unresolved"
    assert first.locations[0].latitude is None
    assert second.locations[0].geocode_status == "unresolved"
    assert store[geocoding.normalize_place("Großparkplatz")].status == "unresolved"


@pytest.mark.asyncio
async def test_service_error_is_not_cached(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    store: dict[str, GeocodeRow] = {}
    client = FakeClient(lambda params: FakeResponse({}, status_code=429))
    install_fakes(monkeypatch, client, store)

    result = await geocoding.geocode_locations(
        GeocodeInput(locations=[make_draft("Hedenusstraße")])
    )

    assert result.locations[0].geocode_status == "unresolved"
    assert result.warnings
    assert store == {}


@pytest.mark.asyncio
async def test_cache_failure_does_not_block_lookup(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    store: dict[str, GeocodeRow] = {}
    client = FakeClient(
        lambda params: FakeResponse(
            make_payload("Hedenusstraße", 10.9769011, 49.5975559)
        )
    )
    install_fakes(monkeypatch, client, store)

    async def fail_get(query: str) -> GeocodeRow | None:
        raise RuntimeError("database unavailable")

    monkeypatch.setattr(geocoding, "_cache_get", fail_get)
    result = await geocoding.geocode_locations(
        GeocodeInput(locations=[make_draft("Hedenusstraße")])
    )

    assert result.locations[0].geocode_status == "found"
    assert len(client.requests) == 1
    assert "Cache" in result.warnings[0]


@pytest.mark.asyncio
async def test_new_request_limit_is_enforced(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    store: dict[str, GeocodeRow] = {}

    def handler(params: dict[str, object]) -> FakeResponse:
        query = str(params["q"]).removesuffix(", Erlangen")
        return FakeResponse(make_payload(query, 10.9769011, 49.5975559))

    client = FakeClient(handler)
    install_fakes(monkeypatch, client, store)
    input = GeocodeInput(
        locations=[make_draft(f"Straße {index}") for index in range(9)]
    )

    result = await geocoding.geocode_locations(input)

    assert len(client.requests) == 8
    assert len(result.locations) == 9
    assert result.locations[-1].geocode_status == "unresolved"
    assert "Limit" in (result.locations[-1].geocode_note or "")
