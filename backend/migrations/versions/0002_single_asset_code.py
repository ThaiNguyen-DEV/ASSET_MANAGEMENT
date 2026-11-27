"""Use one canonical code for asset identity and physical label."""

from alembic import op
import sqlalchemy as sa


revision = "0002_single_asset_code"
down_revision = "0001_core_assets"
branch_labels = None
depends_on = None


def upgrade() -> None:
    bind = op.get_bind()
    conflicting = bind.execute(sa.text(
        "SELECT count(*) FROM asset.assets "
        "WHERE asset_code IS NOT NULL AND label_code IS NOT NULL "
        "AND asset_code <> label_code"
    )).scalar_one()
    if conflicting:
        raise RuntimeError(
            f"Cannot merge asset_code and label_code: {conflicting} asset rows have different values. "
            "Reconcile them before applying this migration."
        )

    op.alter_column("assets", "asset_code", schema="asset", type_=sa.String(250), existing_type=sa.String(100))
    op.execute(sa.text(
        "UPDATE asset.assets SET asset_code = COALESCE(asset_code, label_code) "
        "WHERE asset_code IS NULL AND label_code IS NOT NULL"
    ))
    op.drop_column("assets", "label_code", schema="asset")


def downgrade() -> None:
    op.add_column("assets", sa.Column("label_code", sa.String(250), nullable=True), schema="asset")
    op.execute(sa.text("UPDATE asset.assets SET label_code = asset_code"))
    op.create_unique_constraint("assets_label_code_key", "assets", ["label_code"], schema="asset")
    op.alter_column("assets", "asset_code", schema="asset", type_=sa.String(100), existing_type=sa.String(250))
