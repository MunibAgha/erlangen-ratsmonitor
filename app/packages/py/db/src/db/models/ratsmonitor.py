from datetime import UTC, datetime

from sqlalchemy import Column, DateTime, Text
from sqlmodel import Field, SQLModel


class ReportRow(SQLModel, table=True):
    __tablename__ = "ratsmonitor_reports"

    id: str = Field(primary_key=True, max_length=36)
    source_url: str = Field(max_length=2_048)
    status: str = Field(default="queued", max_length=32, index=True)
    title: str | None = Field(default=None, max_length=500)
    execution_id: str | None = Field(default=None, max_length=255)
    result_json: str | None = Field(default=None, sa_column=Column(Text, nullable=True))
    error: str | None = Field(default=None, sa_column=Column(Text, nullable=True))
    input_tokens: int = Field(default=0)
    output_tokens: int = Field(default=0)
    tokens_estimated: bool = Field(default=False)
    omitted_documents: int = Field(default=0)
    created_at: datetime = Field(
        default_factory=lambda: datetime.now(UTC),
        sa_column=Column(DateTime(timezone=True), nullable=False),
    )
    updated_at: datetime = Field(
        default_factory=lambda: datetime.now(UTC),
        sa_column=Column(DateTime(timezone=True), nullable=False),
    )


class DocumentCacheRow(SQLModel, table=True):
    __tablename__ = "ratsmonitor_document_cache"

    cache_key: str = Field(primary_key=True, max_length=64)
    content_hash: str = Field(max_length=64, index=True)
    result_json: str = Field(sa_column=Column(Text, nullable=False))
    input_tokens: int = Field(default=0)
    output_tokens: int = Field(default=0)
    created_at: datetime = Field(
        default_factory=lambda: datetime.now(UTC),
        sa_column=Column(DateTime(timezone=True), nullable=False),
    )
    updated_at: datetime = Field(
        default_factory=lambda: datetime.now(UTC),
        sa_column=Column(DateTime(timezone=True), nullable=False),
    )


class GeocodeRow(SQLModel, table=True):
    __tablename__ = "ratsmonitor_geocodes"

    query: str = Field(primary_key=True, max_length=500)
    status: str = Field(max_length=32, index=True)
    latitude: float | None = Field(default=None)
    longitude: float | None = Field(default=None)
    display_name: str | None = Field(
        default=None, sa_column=Column(Text, nullable=True)
    )
    created_at: datetime = Field(
        default_factory=lambda: datetime.now(UTC),
        sa_column=Column(DateTime(timezone=True), nullable=False),
    )
    updated_at: datetime = Field(
        default_factory=lambda: datetime.now(UTC),
        sa_column=Column(DateTime(timezone=True), nullable=False),
    )
