"""Add first-level asset category cards."""

import uuid

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql
from app.category_defaults import ASSET_CATEGORY_DEFAULTS


revision = "0010_asset_category_groups"
down_revision = "0009_category_group"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "asset_category_groups",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True, nullable=False),
        sa.Column("name", sa.String(length=120), nullable=False, unique=True),
        sa.Column("is_active", sa.Boolean(), server_default=sa.text("true"), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        schema="asset",
    )
    groups = sa.table(
        "asset_category_groups",
        sa.column("id", postgresql.UUID(as_uuid=True)),
        sa.column("name", sa.String(length=120)),
        schema="asset",
    )
    connection = op.get_bind()
    existing = connection.execute(sa.text(
        "SELECT DISTINCT category_group FROM asset.asset_categories "
        "WHERE category_group IS NOT NULL AND btrim(category_group) <> ''"
    )).scalars().all()
    names = sorted(set(ASSET_CATEGORY_DEFAULTS) | set(existing))
    op.bulk_insert(groups, [{"id": uuid.uuid4(), "name": name} for name in names])
    classifications = sa.table(
        "asset_categories",
        sa.column("id", postgresql.UUID(as_uuid=True)),
        sa.column("name", sa.String(length=120)),
        sa.column("category_group", sa.String(length=120)),
        schema="asset",
    )
    to_insert = []
    for group, children in ASSET_CATEGORY_DEFAULTS.items():
        for name in children:
            existing_id = connection.execute(
                sa.text("SELECT id FROM asset.asset_categories WHERE name = :name"), {"name": name}
            ).scalar_one_or_none()
            if existing_id:
                connection.execute(
                    sa.text("UPDATE asset.asset_categories SET category_group = :group, is_active = true WHERE id = :id"),
                    {"group": group, "id": existing_id},
                )
            else:
                to_insert.append({"id": uuid.uuid4(), "name": name, "category_group": group})
    if to_insert:
        op.bulk_insert(classifications, to_insert)


def downgrade() -> None:
    op.drop_table("asset_category_groups", schema="asset")
