import hashlib
import json
from datetime import UTC, datetime, timedelta

from .models import SummaryResult

CACHE_TTL = timedelta(days=30)
CACHE_VERSION = 1


def _digest(value: object) -> str:
    serialized = json.dumps(
        value, ensure_ascii=False, sort_keys=True, separators=(",", ":")
    )
    return hashlib.sha256(serialized.encode("utf-8")).hexdigest()


def summary_cache_key(
    title: str,
    warnings: list[str],
    payload: list[dict[str, object]],
    max_tokens: int,
    prompt: str,
) -> tuple[str, str]:
    content_hash = _digest(payload)
    cache_key = _digest(
        {
            "version": CACHE_VERSION,
            "model": "mistral-5-flash",
            "prompt": prompt,
            "title": title,
            "warnings": warnings,
            "max_tokens": max_tokens,
            "documents": payload,
        }
    )
    return cache_key, content_hash


def _valid(updated_at: datetime) -> bool:
    if updated_at.tzinfo is None:
        updated_at = updated_at.replace(tzinfo=UTC)
    return datetime.now(UTC) - updated_at <= CACHE_TTL


async def get_cached_summary(cache_key: str) -> SummaryResult | None:
    from db.engine import get_session_maker
    from db.models.ratsmonitor import DocumentCacheRow

    async with get_session_maker()() as session:
        row = await session.get(DocumentCacheRow, cache_key)
    if row is None or not _valid(row.updated_at):
        return None
    return SummaryResult.model_validate_json(row.result_json)


async def store_cached_summary(
    cache_key: str, content_hash: str, result: SummaryResult
) -> None:
    if result.cache_hit:
        return
    from db.engine import get_session_maker
    from db.models.ratsmonitor import DocumentCacheRow

    now = datetime.now(UTC)
    row = DocumentCacheRow(
        cache_key=cache_key,
        content_hash=content_hash,
        result_json=result.model_dump_json(),
        input_tokens=result.input_tokens,
        output_tokens=result.output_tokens,
        created_at=now,
        updated_at=now,
    )
    async with get_session_maker()() as session:
        await session.merge(row)
        await session.commit()
