"""Add per-asset warranty service history."""

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision = "0004_asset_warranty_cases"
down_revision = "0003_category_asset_code_counter"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "asset_warranty_cases",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True, nullable=False),
        sa.Column("asset_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("sent_date", sa.Date(), nullable=False),
        sa.Column("returned_date", sa.Date(), nullable=True),
        sa.Column("provider", sa.String(length=200), nullable=True),
        sa.Column("issue", sa.Text(), nullable=True),
        sa.Column("resolution", sa.Text(), nullable=True),
        sa.Column("notes", sa.Text(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.CheckConstraint("returned_date IS NULL OR returned_date >= sent_date", name="ck_warranty_return_not_before_sent"),
        sa.ForeignKeyConstraint(["asset_id"], ["asset.assets.id"], ondelete="RESTRICT"),
        schema="asset",
    )
    op.create_index("ix_warranty_cases_asset_sent", "asset_warranty_cases", ["asset_id", "sent_date"], schema="asset")
    op.create_index(
        "uq_warranty_case_open_per_asset", "asset_warranty_cases", ["asset_id"],
        unique=True, schema="asset", postgresql_where=sa.text("returned_date IS NULL"),
    )


def downgrade() -> None:
    op.drop_index("uq_warranty_case_open_per_asset", table_name="asset_warranty_cases", schema="asset")
    op.drop_index("ix_warranty_cases_asset_sent", table_name="asset_warranty_cases", schema="asset")
    op.drop_table("asset_warranty_cases", schema="asset")
