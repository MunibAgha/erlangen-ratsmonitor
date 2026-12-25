import sqlalchemy as sa
from alembic import op

revision = "ratsmonitor_0001"
down_revision = None
branch_labels = "ratsmonitor"
depends_on = None


def upgrade() -> None:
    op.create_table(
        "ratsmonitor_reports",
        sa.Column("id", sa.String(length=36), nullable=False),
        sa.Column("source_url", sa.String(length=2048), nullable=False),
        sa.Column("status", sa.String(length=32), nullable=False),
        sa.Column("title", sa.String(length=500), nullable=True),
        sa.Column("execution_id", sa.String(length=255), nullable=True),
        sa.Column("result_json", sa.Text(), nullable=True),
        sa.Column("error", sa.Text(), nullable=True),
        sa.Column("input_tokens", sa.Integer(), nullable=False),
        sa.Column("output_tokens", sa.Integer(), nullable=False),
        sa.Column("tokens_estimated", sa.Boolean(), nullable=False),
        sa.Column("omitted_documents", sa.Integer(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_ratsmonitor_reports_status", "ratsmonitor_reports", ["status"])


def downgrade() -> None:
    op.drop_index("ix_ratsmonitor_reports_status", table_name="ratsmonitor_reports")
    op.drop_table("ratsmonitor_reports")
