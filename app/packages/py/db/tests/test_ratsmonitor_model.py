from db.models.ratsmonitor import ReportRow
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
