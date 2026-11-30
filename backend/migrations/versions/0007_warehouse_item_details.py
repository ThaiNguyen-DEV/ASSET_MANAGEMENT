"""Add storage details and image to warehouse items."""

from alembic import op
import sqlalchemy as sa

revision = "0007_warehouse_item_details"
down_revision = "0006_warehouse_items"
branch_labels = None
depends_on = None


def upgrade() -> None:
    for name, column in [
        ("cabinet_name", sa.String(length=120)),
        ("floor_name", sa.String(length=120)),
        ("storage_section", sa.String(length=120)),
        ("pack_name", sa.String(length=120)),
        ("specifications", sa.Text()),
        ("unit_name", sa.String(length=40)),
        ("usage_location", sa.String(length=200)),
        ("image_data", sa.Text()),
    ]:
        op.add_column("warehouse_items", sa.Column(name, column, nullable=True), schema="asset")


def downgrade() -> None:
    for name in ["image_data", "usage_location", "unit_name", "specifications", "pack_name", "storage_section", "floor_name", "cabinet_name"]:
        op.drop_column("warehouse_items", name, schema="asset")
