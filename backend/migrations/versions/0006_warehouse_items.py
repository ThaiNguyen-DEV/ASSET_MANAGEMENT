"""Create stock warehouse inventory table."""

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision = "0006_warehouse_items"
down_revision = "0005_asset_supplier"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "warehouse_items",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True, nullable=False),
        sa.Column("asset_name", sa.String(length=300), nullable=False),
        sa.Column("category_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("model", sa.String(length=200), nullable=True),
        sa.Column("supplier", sa.String(length=200), nullable=True),
        sa.Column("warranty_term_raw", sa.Text(), nullable=True),
        sa.Column("quantity", sa.Integer(), server_default=sa.text("0"), nullable=False),
        sa.Column("purchase_price", sa.Numeric(18, 2), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.CheckConstraint("quantity >= 0", name="ck_warehouse_items_quantity_nonnegative"),
        sa.ForeignKeyConstraint(["category_id"], ["asset.asset_categories.id"], ondelete="RESTRICT"),
        schema="asset",
    )
    op.create_index("ix_warehouse_items_name_model", "warehouse_items", ["asset_name", "model"], schema="asset")


def downgrade() -> None:
    op.drop_index("ix_warehouse_items_name_model", table_name="warehouse_items", schema="asset")
    op.drop_table("warehouse_items", schema="asset")
