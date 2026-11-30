"""Add supplier / warranty provider to each asset."""

from alembic import op
import sqlalchemy as sa


revision = "0005_asset_supplier"
down_revision = "0004_asset_warranty_cases"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("assets", sa.Column("supplier", sa.String(length=200), nullable=True), schema="asset")


def downgrade() -> None:
    op.drop_column("assets", "supplier", schema="asset")
