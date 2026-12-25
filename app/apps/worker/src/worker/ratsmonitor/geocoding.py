import asyncio
from datetime import UTC, datetime, timedelta
from typing import TYPE_CHECKING

from sqlalchemy.exc import SQLAlchemyError

from .models import GeocodeInput, GeocodeResult, MapLocation, MapLocationDraft

if TYPE_CHECKING:
    from db.models.ratsmonitor import GeocodeRow

PHOTON_ENDPOINT = "https://photon.komoot.io/api/"
ERLANGEN_BBOX = (10.90, 49.48, 11.15, 49.65)
CACHE_TTL = timedelta(days=30)
MAX_NEW_REQUESTS = 8
REQUEST_INTERVAL_SECONDS = 1.1


def normalize_place(value: str) -> str:
    return "".join(character for character in value.casefold() if character.isalnum())


def in_erlangen(longitude: float, latitude: float) -> bool:
    min_lon, min_lat, max_lon, max_lat = ERLANGEN_BBOX
    return min_lon <= longitude <= max_lon and min_lat <= latitude <= max_lat


def _display_name(properties: dict[str, object]) -> str:
    parts: list[str] = []
    for key in ("name", "district", "locality", "city", "county"):
        value = properties.get(key)
        if isinstance(value, str) and value and value not in parts:
            parts.append(value)
    return ", ".join(parts)


def _match_feature(payload: object, street: str) -> tuple[float, float, str] | None:
    if not isinstance(payload, dict) or not isinstance(payload.get("features"), list):
        return None
    expected_name = normalize_place(street)
    for feature in payload["features"]:
        if not isinstance(feature, dict):
            continue
        properties = feature.get("properties")
        geometry = feature.get("geometry")
        if not isinstance(properties, dict) or not isinstance(geometry, dict):
            continue
        if normalize_place(str(properties.get("name", ""))) != expected_name:
            continue
        if properties.get("countrycode") not in (None, "DE"):
            continue
        coordinates = geometry.get("coordinates")
        if not isinstance(coordinates, list) or len(coordinates) < 2:
            continue
        longitude, latitude = coordinates[:2]
        if (
            not isinstance(longitude, (int, float))
            or isinstance(longitude, bool)
            or not isinstance(latitude, (int, float))
            or isinstance(latitude, bool)
            or not in_erlangen(float(longitude), float(latitude))
        ):
            continue
        return float(longitude), float(latitude), _display_name(properties)
    return None


def _cache_valid(row: "GeocodeRow") -> bool:
    updated_at = row.updated_at
    if updated_at.tzinfo is None:
        updated_at = updated_at.replace(tzinfo=UTC)
    return datetime.now(UTC) - updated_at <= CACHE_TTL


async def _cache_get(query: str) -> "GeocodeRow | None":
    from db.engine import get_session_maker
    from db.models.ratsmonitor import GeocodeRow

    async with get_session_maker()() as session:
        row = await session.get(GeocodeRow, query)
    return row if row and _cache_valid(row) else None


async def _cache_set(row: "GeocodeRow") -> None:
    from db.engine import get_session_maker

    async with get_session_maker()() as session:
        await session.merge(row)
        await session.commit()


def _location_from_row(draft: MapLocationDraft, row: "GeocodeRow") -> MapLocation:
    found = (
        row.status == "found" and row.latitude is not None and row.longitude is not None
    )
    return MapLocation(
        **draft.model_dump(),
        latitude=row.latitude if found else None,
        longitude=row.longitude if found else None,
        display_name=row.display_name,
        geocode_status="found" if found else "unresolved",
        geocode_note=None
        if found
        else row.display_name or "Kein eindeutiger Treffer in Erlangen.",
    )


def _for_draft(location: MapLocation, draft: MapLocationDraft) -> MapLocation:
    return location.model_copy(update=draft.model_dump())


def _unresolved(draft: MapLocationDraft, note: str) -> MapLocation:
    return MapLocation(
        **draft.model_dump(), geocode_status="unresolved", geocode_note=note
    )


async def geocode_locations(input: GeocodeInput) -> GeocodeResult:
    import httpx
    from db.models.ratsmonitor import GeocodeRow

    locations: list[MapLocation] = []
    warnings: list[str] = []
    resolved: dict[str, MapLocation] = {}
    cache_available = True
    requests_made = 0
    last_request_at: float | None = None

    def warn_once(message: str) -> None:
        if message not in warnings:
            warnings.append(message)

    async with httpx.AsyncClient(
        timeout=20,
        follow_redirects=False,
        headers={"User-Agent": "ErlangenRatsmonitor/1.0"},
    ) as client:
        for draft in input.locations:
            query = normalize_place(draft.street)
            if not query:
                locations.append(_unresolved(draft, "Der Ortsname ist leer."))
                continue
            if query in resolved:
                locations.append(_for_draft(resolved[query], draft))
                continue

            row = None
            if cache_available:
                try:
                    row = await _cache_get(query)
                except (SQLAlchemyError, OSError, RuntimeError, ValueError):
                    cache_available = False
                    warn_once(
                        "Der Geocode-Cache ist nicht verfügbar; die Karte wird ohne Cache erstellt."
                    )
            if row is not None:
                location = _location_from_row(draft, row)
                resolved[query] = location
                locations.append(location)
                continue

            if requests_made >= MAX_NEW_REQUESTS:
                locations.append(
                    _unresolved(
                        draft,
                        "Das Limit von acht Geocoding-Anfragen pro Bericht ist erreicht.",
                    )
                )
                continue

            if last_request_at is not None:
                elapsed = asyncio.get_running_loop().time() - last_request_at
                await asyncio.sleep(max(0, REQUEST_INTERVAL_SECONDS - elapsed))
            requests_made += 1
            last_request_at = asyncio.get_running_loop().time()
            try:
                response = await client.get(
                    PHOTON_ENDPOINT,
                    params={
                        "q": f"{draft.street}, Erlangen",
                        "limit": 5,
                        "bbox": ",".join(str(value) for value in ERLANGEN_BBOX),
                    },
                )
            except httpx.HTTPError:
                locations.append(
                    _unresolved(draft, "Der Kartendienst war nicht erreichbar.")
                )
                warn_once(
                    "Einige Orte konnten nicht geokodiert werden, weil der Kartendienst nicht erreichbar war."
                )
                continue
            if response.status_code != 200:
                locations.append(
                    _unresolved(
                        draft,
                        f"Der Kartendienst antwortete mit HTTP {response.status_code}.",
                    )
                )
                warn_once(
                    "Einige Orte konnten wegen einer Fehlerantwort des Kartendienstes nicht geokodiert werden."
                )
                continue
            try:
                payload = response.json()
            except ValueError:
                payload = None
            match = _match_feature(payload, draft.street)
            now = datetime.now(UTC)
            if match:
                longitude, latitude, display_name = match
                row = GeocodeRow(
                    query=query,
                    status="found",
                    latitude=latitude,
                    longitude=longitude,
                    display_name=display_name,
                    created_at=now,
                    updated_at=now,
                )
                location = _location_from_row(draft, row)
            else:
                row = GeocodeRow(
                    query=query,
                    status="unresolved",
                    display_name="Kein eindeutiger Straßentreffer in Erlangen.",
                    created_at=now,
                    updated_at=now,
                )
                location = _location_from_row(draft, row)
            resolved[query] = location
            locations.append(location)
            if cache_available:
                try:
                    await _cache_set(row)
                except (SQLAlchemyError, OSError, RuntimeError, ValueError):
                    cache_available = False
                    warn_once(
                        "Der Geocode-Cache konnte nicht gespeichert werden; die Karte bleibt trotzdem verfügbar."
                    )

    return GeocodeResult(locations=locations, warnings=warnings)
