"""Associate classifications with their asset category."""

from alembic import op
import sqlalchemy as sa


revision = "0009_category_group"
down_revision = "0008_warehouse_issue_history"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("asset_categories", sa.Column("category_group", sa.String(length=120), nullable=True), schema="asset")


def downgrade() -> None:
    op.drop_column("asset_categories", "category_group", schema="asset")
