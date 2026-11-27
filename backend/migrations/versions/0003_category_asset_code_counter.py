"""Add per-category sequence used by generated asset identifiers."""

from alembic import op
import sqlalchemy as sa


revision = "0003_category_asset_code_counter"
down_revision = "0002_single_asset_code"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "asset_categories",
        sa.Column("next_asset_number", sa.Integer(), server_default=sa.text("0"), nullable=False),
        schema="asset",
    )


def downgrade() -> None:
    op.drop_column("asset_categories", "next_asset_number", schema="asset")
