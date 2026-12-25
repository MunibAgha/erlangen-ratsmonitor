from db.models.ratsmonitor import DocumentCacheRow, GeocodeRow, ReportRow
from sqlmodel import SQLModel


def test_ratsmonitor_report_table_is_registered() -> None:
    assert "ratsmonitor_reports" in SQLModel.metadata.tables
    assert ReportRow.__tablename__ == "ratsmonitor_reports"


def test_report_defaults_are_safe() -> None:
    row = ReportRow(id="report-1", source_url="https://ratsinfo.erlangen.de/info.asp")
    assert row.status == "queued"
    assert row.input_tokens == 0
    assert row.output_tokens == 0
    assert row.tokens_estimated is False


def test_geocode_cache_is_registered_and_caches_negative_results() -> None:
    assert "ratsmonitor_geocodes" in SQLModel.metadata.tables
    row = GeocodeRow(
        query="grossparkplatz",
        status="unresolved",
        display_name="Kein eindeutiger Treffer",
    )
    assert row.latitude is None
    assert row.longitude is None
    assert row.status == "unresolved"


def test_document_cache_is_registered() -> None:
    assert "ratsmonitor_document_cache" in SQLModel.metadata.tables
    row = DocumentCacheRow(
        cache_key="a" * 64,
        content_hash="b" * 64,
        result_json="{}",
    )
    assert row.input_tokens == 0
    assert row.output_tokens == 0
