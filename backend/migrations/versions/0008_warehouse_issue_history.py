"""Store warehouse issue history without creating assets."""

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision = "0008_warehouse_issue_history"
down_revision = "0007_warehouse_item_details"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "warehouse_issues",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True, nullable=False),
        sa.Column("warehouse_item_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("item_name", sa.String(length=300), nullable=False),
        sa.Column("item_details", postgresql.JSONB(astext_type=sa.Text()), nullable=True),
        sa.Column("quantity", sa.Integer(), nullable=False),
        sa.Column("unit_name", sa.String(length=40), nullable=True),
        sa.Column("recipient_name", sa.String(length=200), nullable=False),
        sa.Column("department_name", sa.String(length=150), nullable=True),
        sa.Column("location_name", sa.String(length=200), nullable=True),
        sa.Column("in_use_date", sa.Date(), nullable=True),
        sa.Column("issued_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.CheckConstraint("quantity > 0", name="ck_warehouse_issues_quantity_positive"),
        sa.ForeignKeyConstraint(["warehouse_item_id"], ["asset.warehouse_items.id"], ondelete="SET NULL"),
        schema="asset",
    )
    op.create_index("ix_warehouse_issues_issued_at", "warehouse_issues", ["issued_at"], schema="asset")


def downgrade() -> None:
    op.drop_index("ix_warehouse_issues_issued_at", table_name="warehouse_issues", schema="asset")
    op.drop_table("warehouse_issues", schema="asset")
