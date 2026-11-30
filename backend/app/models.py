import uuid
from datetime import date, datetime
from decimal import Decimal

from sqlalchemy import Boolean, CheckConstraint, Date, DateTime, ForeignKey, Index, Integer, Numeric, String, Text, UniqueConstraint, func, text
from sqlalchemy.dialects.postgresql import JSONB, UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db import Base


class TimestampMixin:
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now(), nullable=False)


class Department(TimestampMixin, Base):
    __tablename__ = "departments"
    __table_args__ = (UniqueConstraint("code", name="uq_departments_code"), {"schema": "asset"})

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    code: Mapped[str | None] = mapped_column(String(30))
    name: Mapped[str] = mapped_column(String(150), nullable=False, unique=True)
    is_active: Mapped[bool] = mapped_column(Boolean, nullable=False, server_default=text("true"))


class Location(TimestampMixin, Base):
    __tablename__ = "locations"
    __table_args__ = (Index("ix_locations_parent_id", "parent_id"), {"schema": "asset"})

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    code: Mapped[str | None] = mapped_column(String(60), unique=True)
    name: Mapped[str] = mapped_column(String(200), nullable=False)
    location_type: Mapped[str | None] = mapped_column(String(50))
    parent_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True), ForeignKey("asset.locations.id", ondelete="RESTRICT"))
    is_active: Mapped[bool] = mapped_column(Boolean, nullable=False, server_default=text("true"))
    parent: Mapped["Location | None"] = relationship(remote_side="Location.id")


class AssetCategoryGroup(TimestampMixin, Base):
    __tablename__ = "asset_category_groups"
    __table_args__ = ({"schema": "asset"},)

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    name: Mapped[str] = mapped_column(String(120), nullable=False, unique=True)
    is_active: Mapped[bool] = mapped_column(Boolean, nullable=False, server_default=text("true"))


class AssetCategory(TimestampMixin, Base):
    __tablename__ = "asset_categories"
    __table_args__ = (UniqueConstraint("code", name="uq_asset_categories_code"), {"schema": "asset"})

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    code: Mapped[str | None] = mapped_column(String(30))
    name: Mapped[str] = mapped_column(String(120), nullable=False, unique=True)
    category_group: Mapped[str | None] = mapped_column(String(120))
    next_asset_number: Mapped[int] = mapped_column(Integer, nullable=False, server_default=text("0"))
    is_active: Mapped[bool] = mapped_column(Boolean, nullable=False, server_default=text("true"))


class AssetNumberCounter(TimestampMixin, Base):
    __tablename__ = "asset_number_counters"
    __table_args__ = (UniqueConstraint("category_id", "model_key", name="uq_asset_number_counters_scope"), CheckConstraint("last_value >= 0", name="ck_asset_number_counters_last_value_nonnegative"), {"schema": "asset"})

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    category_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), ForeignKey("asset.asset_categories.id", ondelete="RESTRICT"), nullable=False)
    model_key: Mapped[str] = mapped_column(String(200), nullable=False)
    last_value: Mapped[int] = mapped_column(Integer, nullable=False, server_default=text("0"))


class Asset(TimestampMixin, Base):
    __tablename__ = "assets"
    __table_args__ = (
        CheckConstraint("quantity IS NULL OR quantity >= 0", name="ck_assets_quantity_nonnegative"),
        CheckConstraint("purchase_price IS NULL OR purchase_price >= 0", name="ck_assets_purchase_price_nonnegative"),
        CheckConstraint("warranty_duration_months IS NULL OR warranty_duration_months >= 0", name="ck_assets_warranty_months_nonnegative"),
        Index("ix_assets_department_id", "department_id"),
        Index("ix_assets_location_id", "location_id"),
        Index("ix_assets_category_model", "category_id", "model_key"),
        Index("ix_assets_deleted_at", "deleted_at"),
        Index("uq_assets_asset_sequence", "category_id", "model_key", "asset_sequence", unique=True, postgresql_where=text("asset_sequence IS NOT NULL AND deleted_at IS NULL")),
        {"schema": "asset"},
    )

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    asset_id: Mapped[str] = mapped_column(String(20), nullable=False, unique=True, server_default=text("'AST-' || lpad(nextval('asset.asset_id_seq')::text, 6, '0')"))
    source_stt: Mapped[str | None] = mapped_column(String(80))
    asset_name: Mapped[str] = mapped_column(String(300), nullable=False)
    asset_code: Mapped[str | None] = mapped_column(String(250), unique=True)
    department_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True), ForeignKey("asset.departments.id", ondelete="RESTRICT"))
    location_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True), ForeignKey("asset.locations.id", ondelete="RESTRICT"))
    category_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True), ForeignKey("asset.asset_categories.id", ondelete="RESTRICT"))
    user_position: Mapped[str | None] = mapped_column(String(150))
    model: Mapped[str | None] = mapped_column(String(200))
    model_key: Mapped[str | None] = mapped_column(String(200))
    asset_sequence: Mapped[str | None] = mapped_column(String(40))
    quantity: Mapped[int | None] = mapped_column(Integer)
    in_service_date: Mapped[date | None] = mapped_column(Date)
    invoice_date: Mapped[date | None] = mapped_column(Date)
    purchase_price: Mapped[Decimal | None] = mapped_column(Numeric(18, 2))
    supplier: Mapped[str | None] = mapped_column(String(200))
    warranty_type: Mapped[str | None] = mapped_column(String(30))
    warranty_duration_months: Mapped[int | None] = mapped_column(Integer)
    warranty_start_date: Mapped[date | None] = mapped_column(Date)
    warranty_end_date: Mapped[date | None] = mapped_column(Date)
    warranty_limit_value: Mapped[Decimal | None] = mapped_column(Numeric(18, 2))
    warranty_limit_unit: Mapped[str | None] = mapped_column(String(50))
    warranty_term_raw: Mapped[str | None] = mapped_column(Text)
    source_data: Mapped[dict | None] = mapped_column(JSONB)
    deleted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class AssetQrCode(Base):
    __tablename__ = "asset_qr_codes"
    __table_args__ = (Index("uq_asset_qr_active_asset", "asset_id", unique=True, postgresql_where=text("revoked_at IS NULL")), {"schema": "asset"})

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    asset_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), ForeignKey("asset.assets.id", ondelete="RESTRICT"), nullable=False)
    qr_token: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), nullable=False, unique=True, default=uuid.uuid4)
    issued_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    revoked_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class AssetWarrantyCase(TimestampMixin, Base):
    __tablename__ = "asset_warranty_cases"
    __table_args__ = (
        CheckConstraint("returned_date IS NULL OR returned_date >= sent_date", name="ck_warranty_return_not_before_sent"),
        Index("ix_warranty_cases_asset_sent", "asset_id", "sent_date"),
        Index("uq_warranty_case_open_per_asset", "asset_id", unique=True, postgresql_where=text("returned_date IS NULL")),
        {"schema": "asset"},
    )

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    asset_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), ForeignKey("asset.assets.id", ondelete="RESTRICT"), nullable=False)
    sent_date: Mapped[date] = mapped_column(Date, nullable=False)
    returned_date: Mapped[date | None] = mapped_column(Date)
    provider: Mapped[str | None] = mapped_column(String(200))
    issue: Mapped[str | None] = mapped_column(Text)
    resolution: Mapped[str | None] = mapped_column(Text)
    notes: Mapped[str | None] = mapped_column(Text)


class AssetQuantityHistory(Base):
    __tablename__ = "asset_quantity_history"
    __table_args__ = (Index("ix_asset_quantity_history_asset_changed", "asset_id", "changed_at"), {"schema": "asset"})

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    asset_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), ForeignKey("asset.assets.id", ondelete="CASCADE"), nullable=False)
    quantity_before: Mapped[int | None] = mapped_column(Integer)
    quantity_after: Mapped[int] = mapped_column(Integer, nullable=False)
    event_type: Mapped[str] = mapped_column(String(20), nullable=False)
    changed_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), nullable=False)


class WarehouseItem(TimestampMixin, Base):
    __tablename__ = "warehouse_items"
    __table_args__ = (
        CheckConstraint("quantity >= 0", name="ck_warehouse_items_quantity_nonnegative"),
        Index("ix_warehouse_items_name_model", "asset_name", "model"),
        {"schema": "asset"},
    )

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    asset_name: Mapped[str] = mapped_column(String(300), nullable=False)
    category_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True), ForeignKey("asset.asset_categories.id", ondelete="RESTRICT"))
    model: Mapped[str | None] = mapped_column(String(200))
    cabinet_name: Mapped[str | None] = mapped_column(String(120))
    floor_name: Mapped[str | None] = mapped_column(String(120))
    storage_section: Mapped[str | None] = mapped_column(String(120))
    pack_name: Mapped[str | None] = mapped_column(String(120))
    specifications: Mapped[str | None] = mapped_column(Text)
    notes: Mapped[str | None] = mapped_column(Text)
    supplier: Mapped[str | None] = mapped_column(String(200))
    unit_name: Mapped[str | None] = mapped_column(String(40))
    usage_location: Mapped[str | None] = mapped_column(String(200))
    image_data: Mapped[str | None] = mapped_column(Text)
    warranty_term_raw: Mapped[str | None] = mapped_column(Text)
    quantity: Mapped[int] = mapped_column(Integer, nullable=False, server_default=text("0"))
    purchase_price: Mapped[Decimal | None] = mapped_column(Numeric(18, 2))


class WarehouseIssue(TimestampMixin, Base):
    __tablename__ = "warehouse_issues"
    __table_args__ = (
        CheckConstraint("quantity > 0", name="ck_warehouse_issues_quantity_positive"),
        Index("ix_warehouse_issues_issued_at", "issued_at"),
        {"schema": "asset"},
    )

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    warehouse_item_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True), ForeignKey("asset.warehouse_items.id", ondelete="SET NULL"))
    item_name: Mapped[str] = mapped_column(String(300), nullable=False)
    item_details: Mapped[dict | None] = mapped_column(JSONB)
    quantity: Mapped[int] = mapped_column(Integer, nullable=False)
    unit_name: Mapped[str | None] = mapped_column(String(40))
    recipient_name: Mapped[str] = mapped_column(String(200), nullable=False)
    department_name: Mapped[str | None] = mapped_column(String(150))
    location_name: Mapped[str | None] = mapped_column(String(200))
    in_use_date: Mapped[date | None] = mapped_column(Date)
    issued_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), nullable=False)
