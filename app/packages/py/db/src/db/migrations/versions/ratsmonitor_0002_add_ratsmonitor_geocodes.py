import sqlalchemy as sa
from alembic import op

revision = "ratsmonitor_0002"
down_revision = "ratsmonitor_0001"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "ratsmonitor_geocodes",
        sa.Column("query", sa.String(length=500), nullable=False),
        sa.Column("status", sa.String(length=32), nullable=False),
        sa.Column("latitude", sa.Float(), nullable=True),
        sa.Column("longitude", sa.Float(), nullable=True),
        sa.Column("display_name", sa.Text(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.PrimaryKeyConstraint("query"),
    )
    op.create_index(
        "ix_ratsmonitor_geocodes_status", "ratsmonitor_geocodes", ["status"]
    )


def downgrade() -> None:
    op.drop_index("ix_ratsmonitor_geocodes_status", table_name="ratsmonitor_geocodes")
    op.drop_table("ratsmonitor_geocodes")
