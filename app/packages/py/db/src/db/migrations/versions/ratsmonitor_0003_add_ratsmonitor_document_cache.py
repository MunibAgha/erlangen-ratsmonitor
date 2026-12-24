import sqlalchemy as sa
from alembic import op

revision = "ratsmonitor_0003"
down_revision = "ratsmonitor_0002"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "ratsmonitor_document_cache",
        sa.Column("cache_key", sa.String(length=64), nullable=False),
        sa.Column("content_hash", sa.String(length=64), nullable=False),
        sa.Column("result_json", sa.Text(), nullable=False),
        sa.Column("input_tokens", sa.Integer(), nullable=False),
        sa.Column("output_tokens", sa.Integer(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.PrimaryKeyConstraint("cache_key"),
    )
    op.create_index(
        "ix_ratsmonitor_document_cache_content_hash",
        "ratsmonitor_document_cache",
        ["content_hash"],
    )


def downgrade() -> None:
    op.drop_index(
        "ix_ratsmonitor_document_cache_content_hash",
        table_name="ratsmonitor_document_cache",
    )
    op.drop_table("ratsmonitor_document_cache")
