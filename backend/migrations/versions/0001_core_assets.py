"""Create asset catalog and core asset tables."""

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql


revision = "0001_core_assets"
down_revision = None
branch_labels = None
depends_on = None

SCHEMA = "asset"


def upgrade() -> None:
    op.execute("CREATE SCHEMA IF NOT EXISTS asset")
    op.execute("CREATE SEQUENCE asset.asset_id_seq AS bigint START WITH 1 INCREMENT BY 1 NO CYCLE")

    op.create_table(
        "departments",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("code", sa.String(30)),
        sa.Column("name", sa.String(150), nullable=False, unique=True),
        sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.text("true")),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.UniqueConstraint("code", name="uq_departments_code"),
        schema=SCHEMA,
    )
    op.create_table(
        "locations",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("code", sa.String(60), unique=True),
        sa.Column("name", sa.String(200), nullable=False),
        sa.Column("location_type", sa.String(50)),
        sa.Column("parent_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("asset.locations.id", ondelete="RESTRICT")),
        sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.text("true")),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        schema=SCHEMA,
    )
    op.create_index("ix_locations_parent_id", "locations", ["parent_id"], schema=SCHEMA)
    op.create_table(
        "asset_categories",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("code", sa.String(30)),
        sa.Column("name", sa.String(120), nullable=False, unique=True),
        sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.text("true")),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.UniqueConstraint("code", name="uq_asset_categories_code"),
        schema=SCHEMA,
    )
    op.create_table(
        "asset_number_counters",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("category_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("asset.asset_categories.id", ondelete="RESTRICT"), nullable=False),
        sa.Column("model_key", sa.String(200), nullable=False),
        sa.Column("last_value", sa.Integer(), nullable=False, server_default=sa.text("0")),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.UniqueConstraint("category_id", "model_key", name="uq_asset_number_counters_scope"),
        sa.CheckConstraint("last_value >= 0", name="ck_asset_number_counters_last_value_nonnegative"),
        schema=SCHEMA,
    )
    op.create_table(
        "assets",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("asset_id", sa.String(20), nullable=False, unique=True, server_default=sa.text("'AST-' || lpad(nextval('asset.asset_id_seq')::text, 6, '0')")),
        sa.Column("source_stt", sa.String(80)),
        sa.Column("asset_name", sa.String(300), nullable=False),
        sa.Column("asset_code", sa.String(100), unique=True),
        sa.Column("department_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("asset.departments.id", ondelete="RESTRICT")),
        sa.Column("location_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("asset.locations.id", ondelete="RESTRICT")),
        sa.Column("category_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("asset.asset_categories.id", ondelete="RESTRICT")),
        sa.Column("user_position", sa.String(150)),
        sa.Column("model", sa.String(200)),
        sa.Column("model_key", sa.String(200)),
        sa.Column("asset_sequence", sa.String(40)),
        sa.Column("quantity", sa.Integer()),
        sa.Column("in_service_date", sa.Date()),
        sa.Column("invoice_date", sa.Date()),
        sa.Column("purchase_price", sa.Numeric(18, 2)),
        sa.Column("warranty_type", sa.String(30)),
        sa.Column("warranty_duration_months", sa.Integer()),
        sa.Column("warranty_start_date", sa.Date()),
        sa.Column("warranty_end_date", sa.Date()),
        sa.Column("warranty_limit_value", sa.Numeric(18, 2)),
        sa.Column("warranty_limit_unit", sa.String(50)),
        sa.Column("warranty_term_raw", sa.Text()),
        sa.Column("label_code", sa.String(250), unique=True),
        sa.Column("source_data", postgresql.JSONB()),
        sa.Column("deleted_at", sa.DateTime(timezone=True)),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.CheckConstraint("quantity IS NULL OR quantity >= 0", name="ck_assets_quantity_nonnegative"),
        sa.CheckConstraint("purchase_price IS NULL OR purchase_price >= 0", name="ck_assets_purchase_price_nonnegative"),
        sa.CheckConstraint("warranty_duration_months IS NULL OR warranty_duration_months >= 0", name="ck_assets_warranty_months_nonnegative"),
        schema=SCHEMA,
    )
    op.create_index("ix_assets_department_id", "assets", ["department_id"], schema=SCHEMA)
    op.create_index("ix_assets_location_id", "assets", ["location_id"], schema=SCHEMA)
    op.create_index("ix_assets_category_model", "assets", ["category_id", "model_key"], schema=SCHEMA)
    op.create_index("ix_assets_deleted_at", "assets", ["deleted_at"], schema=SCHEMA)
    op.create_index("uq_assets_asset_sequence", "assets", ["category_id", "model_key", "asset_sequence"], unique=True, schema=SCHEMA, postgresql_where=sa.text("asset_sequence IS NOT NULL AND deleted_at IS NULL"))
    op.create_table(
        "asset_qr_codes",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("asset_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("asset.assets.id", ondelete="RESTRICT"), nullable=False),
        sa.Column("qr_token", postgresql.UUID(as_uuid=True), nullable=False, unique=True),
        sa.Column("issued_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.Column("revoked_at", sa.DateTime(timezone=True)),
        schema=SCHEMA,
    )
    op.create_index("uq_asset_qr_active_asset", "asset_qr_codes", ["asset_id"], unique=True, schema=SCHEMA, postgresql_where=sa.text("revoked_at IS NULL"))


def downgrade() -> None:
    op.drop_table("asset_qr_codes", schema=SCHEMA)
    op.drop_index("uq_assets_asset_sequence", table_name="assets", schema=SCHEMA)
    op.drop_index("ix_assets_deleted_at", table_name="assets", schema=SCHEMA)
    op.drop_index("ix_assets_category_model", table_name="assets", schema=SCHEMA)
    op.drop_index("ix_assets_location_id", table_name="assets", schema=SCHEMA)
    op.drop_index("ix_assets_department_id", table_name="assets", schema=SCHEMA)
    op.drop_table("assets", schema=SCHEMA)
    op.drop_table("asset_number_counters", schema=SCHEMA)
    op.drop_table("asset_categories", schema=SCHEMA)
    op.drop_index("ix_locations_parent_id", table_name="locations", schema=SCHEMA)
    op.drop_table("locations", schema=SCHEMA)
    op.drop_table("departments", schema=SCHEMA)
    op.execute("DROP SEQUENCE asset.asset_id_seq")
