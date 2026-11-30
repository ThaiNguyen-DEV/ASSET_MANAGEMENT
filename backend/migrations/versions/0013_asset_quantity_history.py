"""Track quantity history for unlabeled assets."""

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql


revision = "0013_asset_quantity_history"
down_revision = "0012_warehouse_item_notes"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "asset_quantity_history",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True, nullable=False),
        sa.Column("asset_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("quantity_before", sa.Integer(), nullable=True),
        sa.Column("quantity_after", sa.Integer(), nullable=False),
        sa.Column("event_type", sa.String(length=20), nullable=False),
        sa.Column("changed_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.ForeignKeyConstraint(["asset_id"], ["asset.assets.id"], ondelete="CASCADE"),
        schema="asset",
    )
    op.create_index(
        "ix_asset_quantity_history_asset_changed",
        "asset_quantity_history",
        ["asset_id", "changed_at"],
        schema="asset",
    )
    op.execute("GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE asset.asset_quantity_history TO caro_app")
    op.execute(sa.text("""
        INSERT INTO asset.asset_quantity_history (id, asset_id, quantity_before, quantity_after, event_type, changed_at)
        SELECT gen_random_uuid(), id, NULL, COALESCE(quantity, 0), 'baseline', now()
        FROM asset.assets
        WHERE deleted_at IS NULL
          AND quantity IS NOT NULL
          AND source_data->>'labelRequired' = 'false'
    """))


def downgrade() -> None:
    op.drop_index("ix_asset_quantity_history_asset_changed", table_name="asset_quantity_history", schema="asset")
    op.drop_table("asset_quantity_history", schema="asset")
