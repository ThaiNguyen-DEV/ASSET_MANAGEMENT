"""Add notes to warehouse stock items."""

from alembic import op
import sqlalchemy as sa


revision = "0012_warehouse_item_notes"
down_revision = "0011_seed_asset_classifications"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("warehouse_items", sa.Column("notes", sa.Text(), nullable=True), schema="asset")


def downgrade() -> None:
    op.drop_column("warehouse_items", "notes", schema="asset")
