import re
import unicodedata
import uuid
from calendar import monthrange
from datetime import date, datetime, timezone
from decimal import Decimal, InvalidOperation

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import and_, delete, func, select
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.db import SessionLocal
from app.models import Asset, AssetCategory, AssetCategoryGroup, AssetNumberCounter, AssetQrCode, AssetQuantityHistory, AssetWarrantyCase, Department, Location, WarehouseIssue, WarehouseItem
from app.schemas import AssetBulkCreateRequest, AssetImportRequest, AssetPayload, CatalogDeletePayload, CatalogPayload, CatalogRenamePayload, LoginRequest, LoginResponse, WarrantyCaseCreateRequest, WarrantyCaseReturnRequest, WarehouseImportRequest, WarehouseItemPayload, WarehouseIssueRequest
from app.security import TOKEN_TTL_SECONDS, authenticate, require_admin


router = APIRouter(prefix="/api")


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def _clean(value: str | None) -> str | None:
    text = str(value or "").strip()
    return text if text and text.lower() != "na" else None


def _parse_date(value: str | None) -> date | None:
    value = _clean(value)
    if not value:
        return None
    for pattern in ("%Y-%m-%d", "%d/%m/%Y", "%d-%m-%Y", "%m/%d/%Y"):
        try:
            return datetime.strptime(value, pattern).date()
        except ValueError:
            continue
    raise HTTPException(status_code=422, detail=f"Ngày không hợp lệ: {value}")


def _asset_code(payload: AssetPayload, asset_id: uuid.UUID) -> str | None:
    supplied = _clean(payload.assetCode) or _clean(payload.labelCode)
    if supplied:
        return supplied
    return None


def _code_segment(value: str | None, separator: str = "-") -> str:
    text = unicodedata.normalize("NFD", value or "")
    text = "".join(char for char in text if unicodedata.category(char) != "Mn")
    text = text.replace("đ", "d").replace("Đ", "D")
    normalized = text.upper()
    if separator:
        return re.sub(r"[^A-Z0-9]+", separator, normalized).strip(separator)
    return re.sub(r"[^A-Z0-9]+", "", normalized)


def _generated_asset_code(db: Session, department: Department | None, category: AssetCategory | None, model: str | None, asset_id: uuid.UUID) -> tuple[str, str] | None:
    if not department or not category or not _clean(model):
        return None
    department_key = _code_segment(department.code or department.name)
    category_key = _code_segment(category.code or category.name, "_")
    model_key = re.sub(r"[^A-Z0-9]", "", _code_segment(model, ""))
    if not department_key or not category_key or not model_key:
        return None
    normalized_model = _clean(model).casefold()
    existing_count = db.scalar(select(func.count(Asset.id)).where(
        Asset.category_id == category.id,
        Asset.model_key == normalized_model,
        Asset.deleted_at.is_(None),
    )) or 0
    next_number = db.scalar(
        pg_insert(AssetNumberCounter)
        .values(id=uuid.uuid4(), category_id=category.id, model_key=normalized_model, last_value=existing_count + 1)
        .on_conflict_do_update(
            index_elements=[AssetNumberCounter.category_id, AssetNumberCounter.model_key],
            set_={"last_value": func.greatest(AssetNumberCounter.last_value, existing_count) + 1},
        )
        .returning(AssetNumberCounter.last_value)
    )
    short_uuid = f"{asset_id.int % 10_000_000_000:010d}"
    return f"MRN-{department_key}-{category_key}_{model_key}-{next_number:03d}-{short_uuid}", str(next_number)


def _get_or_create_name(db: Session, model, name: str | None):
    name = _clean(name)
    if not name:
        return None
    row = db.scalar(select(model).where(model.name.ilike(name)).limit(1))
    if row:
        return row
    row = model(name=name)
    db.add(row)
    db.flush()
    return row


def _identity(payload: AssetPayload) -> str:
    values = [payload.stt or "", payload.name, payload.department or "", payload.location or "", payload.category or "", payload.model or "", payload.quantity if payload.quantity is not None else ""]
    return "|".join(str(value).strip().casefold() for value in values)


def _row_identity(db: Session, row: Asset) -> str:
    department = db.get(Department, row.department_id) if row.department_id else None
    location = db.get(Location, row.location_id) if row.location_id else None
    category = db.get(AssetCategory, row.category_id) if row.category_id else None
    values = [row.source_stt or "", row.asset_name, department.name if department else "", location.name if location else "", category.name if category else "", row.model or "", row.quantity if row.quantity is not None else ""]
    return "|".join(str(value).strip().casefold() for value in values)


def _apply_payload(db: Session, payload: AssetPayload, row: Asset | None = None) -> Asset:
    row = row or Asset(id=payload.id or uuid.uuid4(), asset_name=payload.name.strip())
    department = _get_or_create_name(db, Department, payload.department)
    location = _get_or_create_name(db, Location, payload.location)
    category = _get_or_create_name(db, AssetCategory, payload.category)
    if payload.categoryGroup and not db.scalar(select(AssetCategoryGroup.id).where(AssetCategoryGroup.name == payload.categoryGroup.strip(), AssetCategoryGroup.is_active.is_(True))):
        raise HTTPException(status_code=422, detail="Vui lòng chọn danh mục đang hoạt động")
    if category and payload.categoryGroup:
        category.category_group = payload.categoryGroup.strip()

    incoming_code = _asset_code(payload, row.id) if payload.labelRequired else None
    generated_sequence = None
    if payload.labelRequired and not incoming_code and not row.asset_code:
        generated = _generated_asset_code(db, department, category, payload.model, row.id)
        if generated:
            incoming_code, generated_sequence = generated
    # Asset identifiers are immutable after they are first assigned.
    if row.asset_code and incoming_code and incoming_code != row.asset_code:
        incoming_code = row.asset_code

    quantity = None
    quantity_text = _clean(str(payload.quantity)) if payload.quantity is not None else None
    if quantity_text:
        try:
            quantity = int(quantity_text)
        except ValueError as exc:
            raise HTTPException(status_code=422, detail="Số lượng phải là số nguyên") from exc
        if quantity < 0:
            raise HTTPException(status_code=422, detail="Số lượng không được âm")

    price = None
    price_text = _clean(str(payload.value)) if payload.value is not None else None
    if price_text:
        try:
            price = Decimal(price_text.replace(",", ""))
        except InvalidOperation as exc:
            raise HTTPException(status_code=422, detail="Giá trị thiết bị không hợp lệ") from exc
        if price < 0:
            raise HTTPException(status_code=422, detail="Giá trị thiết bị không được âm")

    invoice_date = _parse_date(payload.invoiceDate)
    in_service_date = _parse_date(payload.inUseDate)
    warranty = _clean(payload.warranty)
    duration = None
    end_date = None
    term = re.search(r"(\d+(?:[.,]\d+)?)\s*(tháng|thang|months?|năm|nam|years?)", warranty or "", re.I)
    start_date = invoice_date or in_service_date
    if term:
        factor = 12 if re.search(r"năm|nam|years?", term.group(2), re.I) else 1
        duration = round(float(term.group(1).replace(",", ".")) * factor)
        if duration > 0 and start_date:
            month_index = start_date.month - 1 + duration
            year = start_date.year + month_index // 12
            month = month_index % 12 + 1
            end_date = date(year, month, min(start_date.day, monthrange(year, month)[1]))

    row.asset_name = payload.name.strip()
    row.asset_code = incoming_code
    if generated_sequence:
        row.asset_sequence = generated_sequence
    row.department_id = department.id if department else None
    row.location_id = location.id if location else None
    row.category_id = category.id if category else None
    row.user_position = _clean(payload.userTitle)
    row.model = _clean(payload.model)
    row.model_key = (row.model or "").casefold() or None
    row.source_stt = _clean(payload.stt)
    row.quantity = quantity
    row.in_service_date = in_service_date
    row.invoice_date = invoice_date
    row.purchase_price = price
    row.supplier = _clean(payload.supplier)
    row.warranty_type = "duration" if duration else ("unknown" if not warranty or warranty.casefold() == "không rõ" else "other")
    row.warranty_duration_months = duration
    row.warranty_start_date = start_date if duration else None
    row.warranty_end_date = end_date
    row.warranty_term_raw = warranty
    row.source_data = {**(payload.sourceData or {}), "categoryGroup": payload.categoryGroup or (payload.sourceData or {}).get("categoryGroup", ""), "notes": _clean(payload.notes), "labelRequired": payload.labelRequired}
    return row


def _ensure_qr(db: Session, row: Asset, requested_token: uuid.UUID | None = None) -> uuid.UUID:
    active = db.scalar(select(AssetQrCode).where(and_(AssetQrCode.asset_id == row.id, AssetQrCode.revoked_at.is_(None))))
    if active:
        return active.qr_token
    token = requested_token or uuid.uuid4()
    if db.scalar(select(AssetQrCode.id).where(AssetQrCode.qr_token == token)):
        raise HTTPException(status_code=409, detail="QR token đã tồn tại")
    db.add(AssetQrCode(asset_id=row.id, qr_token=token))
    return token


def _revoke_qr(db: Session, row: Asset) -> None:
    now = datetime.now(timezone.utc)
    for code in db.scalars(select(AssetQrCode).where(AssetQrCode.asset_id == row.id, AssetQrCode.revoked_at.is_(None))):
        code.revoked_at = now


def _record_initial_quantity(db: Session, row: Asset, event_type: str = "initial", quantity: int | None = None) -> None:
    recorded_quantity = row.quantity if quantity is None else quantity
    if recorded_quantity is None:
        return
    db.add(AssetQuantityHistory(
        asset_id=row.id,
        quantity_before=None,
        quantity_after=recorded_quantity,
        event_type=event_type,
    ))


def _record_quantity_update(db: Session, row: Asset, previous_quantity: int | None, was_unlabeled: bool) -> None:
    is_unlabeled = (row.source_data or {}).get("labelRequired", True) is False
    if not is_unlabeled:
        return
    has_history = db.scalar(select(AssetQuantityHistory.id).where(AssetQuantityHistory.asset_id == row.id).limit(1))
    if not has_history:
        if was_unlabeled:
            _record_initial_quantity(db, row, "baseline", previous_quantity)
        else:
            _record_initial_quantity(db, row, "initial")
    if was_unlabeled and previous_quantity is not None and row.quantity is not None and previous_quantity != row.quantity:
        db.add(AssetQuantityHistory(
            asset_id=row.id,
            quantity_before=previous_quantity,
            quantity_after=row.quantity,
            event_type="change",
        ))


def _serialize(row: Asset, department: str | None, location: str | None, category: str | None, category_group: str | None, token: uuid.UUID | None) -> dict:
    return {
        "id": str(row.id), "token": str(token or ""), "stt": row.source_stt or "",
        "createdAt": row.created_at.isoformat() if row.created_at else "",
        "name": row.asset_name, "department": department or "", "location": location or "",
        "userTitle": row.user_position or "", "assetCode": row.asset_code or "", "labelCode": row.asset_code or "",
        "model": row.model or "", "quantity": row.quantity if row.quantity is not None else "",
        "inUseDate": row.in_service_date.isoformat() if row.in_service_date else "",
        "invoiceDate": row.invoice_date.isoformat() if row.invoice_date else "",
        "value": str(row.purchase_price) if row.purchase_price is not None else "", "supplier": row.supplier or "",
        "warranty": row.warranty_term_raw or "", "category": category or "",
        "categoryGroup": category_group or (row.source_data or {}).get("categoryGroup", ""), "notes": (row.source_data or {}).get("notes", ""), "labelRequired": (row.source_data or {}).get("labelRequired", True), "sourceData": row.source_data,
    }


def _asset_query(db: Session, where=None):
    stmt = select(Asset, Department.name, Location.name, AssetCategory.name, AssetCategory.category_group, AssetQrCode.qr_token)
    stmt = stmt.outerjoin(Department, Asset.department_id == Department.id)
    stmt = stmt.outerjoin(Location, Asset.location_id == Location.id)
    stmt = stmt.outerjoin(AssetCategory, Asset.category_id == AssetCategory.id)
    stmt = stmt.outerjoin(AssetQrCode, and_(AssetQrCode.asset_id == Asset.id, AssetQrCode.revoked_at.is_(None)))
    stmt = stmt.where(Asset.deleted_at.is_(None))
    if where is not None:
        stmt = stmt.where(where)
    return stmt


@router.get("/health")
def api_health(db: Session = Depends(get_db)):
    try:
        db.execute(select(1))
    except Exception as exc:
        raise HTTPException(status_code=503, detail="Database unavailable") from exc
    return {"status": "ok", "database": "ok"}


def _save(db: Session, payload: AssetPayload, row: Asset | None = None) -> Asset:
    is_new = row is None
    if is_new:
        row = Asset(id=payload.id or uuid.uuid4(), asset_name=payload.name.strip())
    _apply_payload(db, payload, row)
    db.add(row)
    db.flush()
    if payload.labelRequired:
        _ensure_qr(db, row, payload.token if is_new else None)
    elif is_new:
        _record_initial_quantity(db, row)
    return row


@router.post("/auth/login", response_model=LoginResponse)
def login(payload: LoginRequest):
    token = authenticate(payload.username, payload.password)
    if token is None:
        raise HTTPException(status_code=401, detail="Username hoặc mật khẩu không đúng")
    return LoginResponse(access_token=token, expires_in=TOKEN_TTL_SECONDS)


@router.get("/assets")
def list_assets(_admin: str = Depends(require_admin), db: Session = Depends(get_db)):
    return [_serialize(*row) for row in db.execute(_asset_query(db).order_by(Asset.created_at.desc())).all()]


@router.get("/assets/public/{token}")
def public_asset(token: uuid.UUID, db: Session = Depends(get_db)):
    row = db.execute(_asset_query(db, AssetQrCode.qr_token == token)).first()
    if not row:
        raise HTTPException(status_code=404, detail="Không tìm thấy thiết bị")
    result = _serialize(*row)
    result.pop("sourceData", None)
    return result


@router.post("/assets", status_code=201)
def create_asset(payload: AssetPayload, _admin: str = Depends(require_admin), db: Session = Depends(get_db)):
    try:
        row = _save(db, payload)
        db.commit()
        return _serialize(*db.execute(_asset_query(db, Asset.id == row.id)).one())
    except IntegrityError as exc:
        db.rollback()
        raise HTTPException(status_code=409, detail="Mã thiết bị hoặc dữ liệu danh mục đã tồn tại") from exc


@router.put("/assets/{asset_id}")
def update_asset(asset_id: uuid.UUID, payload: AssetPayload, _admin: str = Depends(require_admin), db: Session = Depends(get_db)):
    row = db.scalar(select(Asset).where(Asset.id == asset_id, Asset.deleted_at.is_(None)))
    if not row:
        raise HTTPException(status_code=404, detail="Không tìm thấy thiết bị")
    try:
        previous_quantity = row.quantity
        was_unlabeled = (row.source_data or {}).get("labelRequired", True) is False
        _apply_payload(db, payload, row)
        db.flush()
        if payload.labelRequired:
            _ensure_qr(db, row)
        else:
            _revoke_qr(db, row)
            _record_quantity_update(db, row, previous_quantity, was_unlabeled)
        db.commit()
        return _serialize(*db.execute(_asset_query(db, Asset.id == row.id)).one())
    except IntegrityError as exc:
        db.rollback()
        raise HTTPException(status_code=409, detail="Mã thiết bị hoặc dữ liệu danh mục đã tồn tại") from exc


@router.delete("/assets/{asset_id}", status_code=204)
def delete_asset(asset_id: uuid.UUID, _admin: str = Depends(require_admin), db: Session = Depends(get_db)):
    row = db.scalar(select(Asset).where(Asset.id == asset_id, Asset.deleted_at.is_(None)))
    if not row:
        raise HTTPException(status_code=404, detail="Không tìm thấy thiết bị")
    # These records reference assets with ON DELETE RESTRICT. Remove dependent
    # history and QR tokens before deleting the asset permanently.
    db.execute(delete(AssetWarrantyCase).where(AssetWarrantyCase.asset_id == row.id))
    db.execute(delete(AssetQrCode).where(AssetQrCode.asset_id == row.id))
    db.delete(row)
    db.commit()


@router.post("/assets/import")
def import_assets(payload: AssetImportRequest, _admin: str = Depends(require_admin), db: Session = Depends(get_db)):
    all_rows = list(db.scalars(select(Asset)))
    active_rows = [row for row in all_rows if row.deleted_at is None]
    candidates = all_rows
    by_code = {row.asset_code: row for row in candidates if row.asset_code}
    added = updated = skipped = 0
    seen_codes: set[str] = set()
    imported_ids: set[uuid.UUID] = set()
    try:
        for item in payload.assets:
            code = _asset_code(item, item.id or uuid.uuid4())
            if code and code in seen_codes:
                skipped += 1
                continue
            if code:
                seen_codes.add(code)
            explicit_code = _clean(item.assetCode) or _clean(item.labelCode)
            row = by_code.get(code) if explicit_code and code else None
            if row is None:
                row = next((candidate for candidate in candidates if _identity(item) == _row_identity(db, candidate)), None)
            if row and payload.mode == "merge":
                skipped += 1
                continue
            if row and payload.mode in ("update", "replace"):
                previous_quantity = row.quantity
                was_unlabeled = (row.source_data or {}).get("labelRequired", True) is False
                _apply_payload(db, item, row)
                row.deleted_at = None
                if item.labelRequired:
                    _ensure_qr(db, row)
                else:
                    _revoke_qr(db, row)
                    _record_quantity_update(db, row, previous_quantity, was_unlabeled)
                updated += 1
                imported_ids.add(row.id)
            else:
                saved = _save(db, item)
                imported_ids.add(saved.id)
                candidates.append(saved)
                if saved.asset_code:
                    by_code[saved.asset_code] = saved
                added += 1
        if payload.mode == "replace":
            now = datetime.now(timezone.utc)
            for row in active_rows:
                if row.id in imported_ids:
                    continue
                row.deleted_at = now
                for qr in db.scalars(select(AssetQrCode).where(AssetQrCode.asset_id == row.id, AssetQrCode.revoked_at.is_(None))):
                    qr.revoked_at = now
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise HTTPException(status_code=409, detail="Import bị trùng mã thiết bị hoặc dữ liệu danh mục") from exc
    return {"added": added, "updated": updated, "skipped": skipped}


@router.get("/catalogs")
def list_catalogs(_admin: str = Depends(require_admin), db: Session = Depends(get_db)):
    category_rows = list(db.scalars(select(AssetCategory).where(AssetCategory.is_active.is_(True)).order_by(AssetCategory.name)))
    category_options: dict[str, list[str]] = {}
    for row in category_rows:
        if row.category_group:
            category_options.setdefault(row.category_group, []).append(row.name)
    return {
        "departments": list(db.scalars(select(Department.name).where(Department.is_active.is_(True)).order_by(Department.name))),
        "locations": list(db.scalars(select(Location.name).where(Location.is_active.is_(True)).order_by(Location.name))),
        "categories": [row.name for row in category_rows],
        "categoryGroups": list(db.scalars(select(AssetCategoryGroup.name).where(AssetCategoryGroup.is_active.is_(True)).order_by(AssetCategoryGroup.name))),
        "categoryOptions": category_options,
    }


_CATALOGS = {"departments": Department, "locations": Location, "categories": AssetCategory, "categoryGroups": AssetCategoryGroup}


@router.post("/catalogs/{kind}", status_code=201)
def add_catalog(kind: str, payload: CatalogPayload, _admin: str = Depends(require_admin), db: Session = Depends(get_db)):
    model = _CATALOGS.get(kind)
    if not model:
        raise HTTPException(status_code=404, detail="Danh mục không hợp lệ")
    name = payload.name.strip()
    if model is AssetCategory and not payload.categoryGroup:
        raise HTTPException(status_code=422, detail="Phân loại phải thuộc một danh mục")
    if model is AssetCategory and not db.scalar(select(AssetCategoryGroup.id).where(AssetCategoryGroup.name == payload.categoryGroup.strip(), AssetCategoryGroup.is_active.is_(True))):
        raise HTTPException(status_code=422, detail="Vui lòng chọn danh mục đang hoạt động")
    if db.scalar(select(model.id).where(model.name.ilike(name))):
        row = db.scalar(select(model).where(model.name.ilike(name)).limit(1))
        if model is AssetCategory and payload.categoryGroup:
            if row.category_group and row.category_group != payload.categoryGroup.strip():
                raise HTTPException(status_code=409, detail=f"Phân loại đã thuộc danh mục “{row.category_group}”.")
            row.category_group = payload.categoryGroup.strip()
            row.is_active = True
            db.commit()
        return {"name": name}
    row = model(name=name)
    if model is AssetCategory and payload.categoryGroup:
        row.category_group = payload.categoryGroup.strip()
    db.add(row)
    try:
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise HTTPException(status_code=409, detail="Tên danh mục đã tồn tại") from exc
    return {"name": name}


@router.patch("/catalogs/{kind}")
def rename_catalog(kind: str, payload: CatalogRenamePayload, _admin: str = Depends(require_admin), db: Session = Depends(get_db)):
    model = _CATALOGS.get(kind)
    if not model:
        raise HTTPException(status_code=404, detail="Danh mục không hợp lệ")
    row = db.scalar(select(model).where(model.name == payload.oldName))
    if not row:
        raise HTTPException(status_code=404, detail="Không tìm thấy danh mục")
    if db.scalar(select(model.id).where(model.name.ilike(payload.newName), model.id != row.id)):
        raise HTTPException(status_code=409, detail="Tên danh mục đã tồn tại")
    old_name = row.name
    row.name = payload.newName.strip()
    if model is AssetCategoryGroup:
        for classification in db.scalars(select(AssetCategory).where(AssetCategory.category_group == old_name)):
            classification.category_group = row.name
        for asset in db.scalars(select(Asset).where(Asset.source_data["categoryGroup"].astext == old_name)):
            asset.source_data = {**(asset.source_data or {}), "categoryGroup": row.name}
    db.commit()
    return {"name": row.name}


@router.post("/catalogs/{kind}/delete")
def delete_catalog(kind: str, payload: CatalogDeletePayload, _admin: str = Depends(require_admin), db: Session = Depends(get_db)):
    model = _CATALOGS.get(kind)
    if not model:
        raise HTTPException(status_code=404, detail="Danh mục không hợp lệ")
    row = db.scalar(select(model).where(model.name == payload.name))
    if not row:
        raise HTTPException(status_code=404, detail="Không tìm thấy danh mục")
    if model is AssetCategoryGroup:
        if db.scalar(select(AssetCategory.id).where(AssetCategory.category_group == row.name).limit(1)):
            raise HTTPException(status_code=409, detail="Không thể xóa danh mục còn phân loại bên trong")
    else:
        column = {Department: Asset.department_id, Location: Asset.location_id, AssetCategory: Asset.category_id}[model]
        if db.scalar(select(Asset.id).where(column == row.id).limit(1)):
            raise HTTPException(status_code=409, detail="Không thể xóa danh mục đang được thiết bị sử dụng")
    if model is AssetCategory and db.scalar(select(WarehouseItem.id).where(WarehouseItem.category_id == row.id).limit(1)):
        raise HTTPException(status_code=409, detail="Không thể xóa phân loại đang được kho sử dụng")
    if model is AssetCategory and db.scalar(select(AssetNumberCounter.id).where(AssetNumberCounter.category_id == row.id).limit(1)):
        # Devices and warehouse references have already been checked above. Remove the
        # now-unneeded sequence counters too, so the classification can be hard-deleted.
        db.execute(delete(AssetNumberCounter).where(AssetNumberCounter.category_id == row.id))
    try:
        db.delete(row)
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise HTTPException(status_code=409, detail="Không thể xóa danh mục vì vẫn còn dữ liệu đang tham chiếu đến danh mục này.") from exc
    return {"deleted": True}


@router.post("/assets/bulk", status_code=201)
def create_assets_bulk(payload: AssetBulkCreateRequest, _admin: str = Depends(require_admin), db: Session = Depends(get_db)):
    base = payload.model_dump(exclude={"count"})
    created_ids: list[uuid.UUID] = []
    try:
        if not payload.labelRequired:
            unit = AssetPayload.model_validate({**base, "id": uuid.uuid4(), "token": None, "assetCode": None, "labelCode": None, "quantity": payload.count})
            row = _save(db, unit)
            created_ids.append(row.id)
        else:
            for _ in range(payload.count):
                unit = AssetPayload.model_validate({
                    **base,
                    "id": uuid.uuid4(),
                    "token": uuid.uuid4(),
                    "assetCode": None,
                    "labelCode": None,
                    "quantity": 1,
                })
                row = _save(db, unit)
                created_ids.append(row.id)
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise HTTPException(status_code=409, detail="Không thể tạo lô thiết bị do mã bị trùng") from exc
    except HTTPException:
        db.rollback()
        raise
    return [
        _serialize(*db.execute(_asset_query(db, Asset.id == asset_id)).one())
        for asset_id in created_ids
    ]


def _serialize_warehouse(row: WarehouseItem, category: str | None, category_group: str | None, include_image: bool = False) -> dict:
    return {
        "id": str(row.id), "name": row.asset_name, "category": category or "", "categoryGroup": category_group or "",
        "model": row.model or "", "supplier": row.supplier or "",
        "cabinetName": row.cabinet_name or "", "floorName": row.floor_name or "",
        "storageSection": row.storage_section or "", "packName": row.pack_name or "",
        "specifications": row.specifications or "", "notes": row.notes or "", "unitName": row.unit_name or "",
        "usageLocation": row.usage_location or "", "imageData": (row.image_data or "") if include_image else "",
        "quantity": row.quantity,
        "value": str(row.purchase_price) if row.purchase_price is not None else "",
    }


def _warehouse_stock_for_payload(db: Session, payload: WarehouseItemPayload) -> WarehouseItem:
    category = _get_or_create_name(db, AssetCategory, payload.category)
    category_group = _clean(payload.categoryGroup)
    if category_group and not category:
        raise HTTPException(status_code=422, detail="Cần chọn phân loại khi đã chọn danh mục")
    if category and category_group:
        if category.category_group and category.category_group != category_group:
            raise HTTPException(status_code=422, detail="Phân loại không thuộc danh mục đã chọn")
        category.category_group = category_group
    model = _clean(payload.model)
    row = db.scalar(select(WarehouseItem).where(
        func.lower(WarehouseItem.asset_name) == payload.name.strip().lower(),
        func.lower(func.coalesce(WarehouseItem.model, "")) == (model or "").lower(),
        func.lower(func.coalesce(WarehouseItem.specifications, "")) == (_clean(payload.specifications) or "").lower(),
        WarehouseItem.category_id.is_not_distinct_from(category.id if category else None),
    ).with_for_update())
    if row:
        row.quantity += payload.quantity
        row.supplier = _clean(payload.supplier) or row.supplier
        row.cabinet_name = _clean(payload.cabinetName) or row.cabinet_name
        row.floor_name = _clean(payload.floorName) or row.floor_name
        row.storage_section = _clean(payload.storageSection) or row.storage_section
        row.pack_name = _clean(payload.packName) or row.pack_name
        row.specifications = _clean(payload.specifications) or row.specifications
        row.notes = _clean(payload.notes) or row.notes
        row.unit_name = _clean(payload.unitName) or row.unit_name
        row.usage_location = _clean(payload.usageLocation) or row.usage_location
        row.image_data = _clean(payload.imageData) or row.image_data
        value = _clean(str(payload.value)) if payload.value is not None else None
        if value is not None:
            try:
                row.purchase_price = Decimal(value.replace(",", ""))
            except InvalidOperation as exc:
                raise HTTPException(status_code=422, detail="Đơn giá không hợp lệ") from exc
            if row.purchase_price < 0:
                raise HTTPException(status_code=422, detail="Đơn giá không được âm")
    else:
        row = WarehouseItem(id=uuid.uuid4())
        _apply_warehouse_payload(db, row, payload)
        db.add(row)
    return row


def _warehouse_query(db: Session):
    return select(WarehouseItem, AssetCategory.name, AssetCategory.category_group).outerjoin(
        AssetCategory, WarehouseItem.category_id == AssetCategory.id
    )


@router.get("/warehouse")
def list_warehouse(_admin: str = Depends(require_admin), db: Session = Depends(get_db)):
    return [_serialize_warehouse(*row) for row in db.execute(_warehouse_query(db).order_by(WarehouseItem.asset_name)).all()]


@router.get("/warehouse/{item_id}")
def get_warehouse_item(item_id: uuid.UUID, _admin: str = Depends(require_admin), db: Session = Depends(get_db)):
    row = db.execute(_warehouse_query(db).where(WarehouseItem.id == item_id)).first()
    if not row:
        raise HTTPException(status_code=404, detail="Không tìm thấy mặt hàng trong kho")
    return _serialize_warehouse(*row, include_image=True)


def _apply_warehouse_payload(db: Session, row: WarehouseItem, payload: WarehouseItemPayload) -> None:
    row.asset_name = payload.name.strip()
    category = _get_or_create_name(db, AssetCategory, payload.category)
    category_group = _clean(payload.categoryGroup)
    if category_group and not category:
        raise HTTPException(status_code=422, detail="Cần chọn phân loại khi đã chọn danh mục")
    if category and category_group:
        if category.category_group and category.category_group != category_group:
            raise HTTPException(status_code=422, detail="Phân loại không thuộc danh mục đã chọn")
        category.category_group = category_group
    row.category_id = category.id if category else None
    row.model = _clean(payload.model)
    row.cabinet_name = _clean(payload.cabinetName)
    row.floor_name = _clean(payload.floorName)
    row.storage_section = _clean(payload.storageSection)
    row.pack_name = _clean(payload.packName)
    row.specifications = _clean(payload.specifications)
    row.notes = _clean(payload.notes)
    row.supplier = _clean(payload.supplier)
    row.unit_name = _clean(payload.unitName)
    row.usage_location = _clean(payload.usageLocation)
    row.image_data = _clean(payload.imageData)
    row.quantity = payload.quantity
    value = _clean(str(payload.value)) if payload.value is not None else None
    try:
        row.purchase_price = Decimal(value.replace(",", "")) if value else None
    except InvalidOperation as exc:
        raise HTTPException(status_code=422, detail="Đơn giá không hợp lệ") from exc
    if row.purchase_price is not None and row.purchase_price < 0:
        raise HTTPException(status_code=422, detail="Đơn giá không được âm")


@router.post("/warehouse", status_code=201)
def add_warehouse_stock(payload: WarehouseItemPayload, _admin: str = Depends(require_admin), db: Session = Depends(get_db)):
    try:
        row = _warehouse_stock_for_payload(db, payload)
    except HTTPException:
        db.rollback()
        raise
    db.commit()
    return _serialize_warehouse(*db.execute(_warehouse_query(db).where(WarehouseItem.id == row.id)).one())


@router.post("/warehouse/import")
def import_warehouse_stock(payload: WarehouseImportRequest, _admin: str = Depends(require_admin), db: Session = Depends(get_db)):
    try:
        for item in payload.items:
            _warehouse_stock_for_payload(db, item)
        db.commit()
    except (HTTPException, IntegrityError):
        db.rollback()
        raise
    return {"imported": len(payload.items)}


@router.put("/warehouse/{item_id}")
def update_warehouse_item(item_id: uuid.UUID, payload: WarehouseItemPayload, _admin: str = Depends(require_admin), db: Session = Depends(get_db)):
    row = db.scalar(select(WarehouseItem).where(WarehouseItem.id == item_id).with_for_update())
    if not row:
        raise HTTPException(status_code=404, detail="Không tìm thấy mặt hàng trong kho")
    _apply_warehouse_payload(db, row, payload)
    db.commit()
    return _serialize_warehouse(*db.execute(_warehouse_query(db).where(WarehouseItem.id == row.id)).one())


@router.delete("/warehouse/{item_id}", status_code=204)
def delete_warehouse_item(item_id: uuid.UUID, _admin: str = Depends(require_admin), db: Session = Depends(get_db)):
    row = db.get(WarehouseItem, item_id)
    if not row:
        raise HTTPException(status_code=404, detail="Không tìm thấy mặt hàng trong kho")
    db.delete(row)
    db.commit()


@router.post("/warehouse/{item_id}/issue", status_code=201)
def issue_warehouse_stock(item_id: uuid.UUID, payload: WarehouseIssueRequest, _admin: str = Depends(require_admin), db: Session = Depends(get_db)):
    row = db.scalar(select(WarehouseItem).where(WarehouseItem.id == item_id).with_for_update())
    if not row:
        raise HTTPException(status_code=404, detail="Không tìm thấy mặt hàng trong kho")
    if payload.count > row.quantity:
        raise HTTPException(status_code=409, detail=f"Trong kho chỉ còn {row.quantity} thiết bị")
    issue_row = WarehouseIssue(
        id=uuid.uuid4(), warehouse_item_id=row.id, item_name=row.asset_name,
        item_details={
            "category": db.get(AssetCategory, row.category_id).name if row.category_id else "",
            "categoryGroup": db.get(AssetCategory, row.category_id).category_group if row.category_id else "",
            "model": row.model or "", "cabinetName": row.cabinet_name or "",
            "floorName": row.floor_name or "", "storageSection": row.storage_section or "",
            "packName": row.pack_name or "", "specifications": row.specifications or "",
            "supplier": row.supplier or "", "imageData": row.image_data or "",
        },
        quantity=payload.count, unit_name=row.unit_name,
        recipient_name=payload.recipientName.strip(),
        department_name=_clean(payload.department), location_name=_clean(payload.location),
        in_use_date=_parse_date(payload.inUseDate),
    )
    row.quantity -= payload.count
    db.add(issue_row)
    try:
        db.commit()
        db.refresh(issue_row)
    except IntegrityError as exc:
        db.rollback()
        raise HTTPException(status_code=409, detail="Không thể xuất thiết bị khỏi kho") from exc
    return _serialize_warehouse_issue(issue_row)


def _serialize_warehouse_issue(row: WarehouseIssue) -> dict:
    return {
        "id": str(row.id), "warehouseItemId": str(row.warehouse_item_id) if row.warehouse_item_id else "",
        "itemName": row.item_name, "itemDetails": row.item_details or {},
        "quantity": row.quantity, "unitName": row.unit_name or "",
        "recipientName": row.recipient_name, "department": row.department_name or "",
        "location": row.location_name or "", "inUseDate": row.in_use_date.isoformat() if row.in_use_date else "",
        "issuedAt": row.issued_at.isoformat() if row.issued_at else "",
    }


@router.get("/warehouse-issues")
def list_warehouse_issues(include_images: bool = False, _admin: str = Depends(require_admin), db: Session = Depends(get_db)):
    rows = db.scalars(select(WarehouseIssue).order_by(WarehouseIssue.issued_at.desc())).all()
    result = []
    for row in rows:
        payload = _serialize_warehouse_issue(row)
        details = dict(payload["itemDetails"])
        if not details.get("categoryGroup") and details.get("category"):
            category = db.scalar(select(AssetCategory).where(AssetCategory.name == details["category"]))
            details["categoryGroup"] = category.category_group if category else ""
        if include_images:
            if not details.get("imageData") and row.warehouse_item_id:
                item = db.get(WarehouseItem, row.warehouse_item_id)
                details["imageData"] = item.image_data if item else ""
        payload["itemDetails"] = details
        result.append(payload)
    return result


def _serialize_warranty_case(row: AssetWarrantyCase) -> dict:
    return {
        "id": str(row.id),
        "assetId": str(row.asset_id),
        "sentDate": row.sent_date.isoformat(),
        "returnedDate": row.returned_date.isoformat() if row.returned_date else "",
        "provider": row.provider or "",
        "issue": row.issue or "",
        "resolution": row.resolution or "",
        "notes": row.notes or "",
        "status": "returned" if row.returned_date else "sent",
        "createdAt": row.created_at.isoformat() if row.created_at else "",
    }


@router.get("/assets/{asset_id}/warranty-cases")
def list_warranty_cases(asset_id: uuid.UUID, _admin: str = Depends(require_admin), db: Session = Depends(get_db)):
    if not db.scalar(select(Asset.id).where(Asset.id == asset_id, Asset.deleted_at.is_(None))):
        raise HTTPException(status_code=404, detail="Không tìm thấy thiết bị")
    rows = db.scalars(
        select(AssetWarrantyCase)
        .where(AssetWarrantyCase.asset_id == asset_id)
        .order_by(AssetWarrantyCase.sent_date.desc(), AssetWarrantyCase.created_at.desc())
    )
    return [_serialize_warranty_case(row) for row in rows]


@router.get("/assets/{asset_id}/quantity-history")
def list_asset_quantity_history(asset_id: uuid.UUID, _admin: str = Depends(require_admin), db: Session = Depends(get_db)):
    asset = db.scalar(select(Asset).where(Asset.id == asset_id, Asset.deleted_at.is_(None)))
    if not asset:
        raise HTTPException(status_code=404, detail="Không tìm thấy thiết bị")
    if (asset.source_data or {}).get("labelRequired", True) is not False:
        raise HTTPException(status_code=409, detail="Lịch sử số lượng chỉ áp dụng cho thiết bị không dán nhãn")
    rows = db.scalars(
        select(AssetQuantityHistory)
        .where(AssetQuantityHistory.asset_id == asset_id)
        .order_by(AssetQuantityHistory.changed_at.desc(), AssetQuantityHistory.id.desc())
    )
    return [{
        "id": str(row.id),
        "quantityBefore": row.quantity_before,
        "quantityAfter": row.quantity_after,
        "eventType": row.event_type,
        "changedAt": row.changed_at.isoformat(),
    } for row in rows]


@router.get("/warranty-cases")
def list_warranty_overview(_admin: str = Depends(require_admin), db: Session = Depends(get_db)):
    rows = db.execute(
        select(AssetWarrantyCase, Asset, Department.name, Location.name, AssetQrCode.qr_token)
        .join(Asset, Asset.id == AssetWarrantyCase.asset_id)
        .outerjoin(Department, Department.id == Asset.department_id)
        .outerjoin(Location, Location.id == Asset.location_id)
        .outerjoin(
            AssetQrCode,
            and_(AssetQrCode.asset_id == Asset.id, AssetQrCode.revoked_at.is_(None)),
        )
        .where(Asset.deleted_at.is_(None))
        .order_by(AssetWarrantyCase.sent_date.desc(), AssetWarrantyCase.created_at.desc())
    ).all()
    return [
        {
            **_serialize_warranty_case(case),
            "assetToken": str(token or ""),
            "assetName": asset.asset_name,
            "assetCode": asset.asset_code or "",
            "department": department or "",
            "location": location or "",
            "model": asset.model or "",
        }
        for case, asset, department, location, token in rows
    ]


@router.post("/assets/{asset_id}/warranty-cases", status_code=201)
def create_warranty_case(asset_id: uuid.UUID, payload: WarrantyCaseCreateRequest, _admin: str = Depends(require_admin), db: Session = Depends(get_db)):
    if not db.scalar(select(Asset.id).where(Asset.id == asset_id, Asset.deleted_at.is_(None))):
        raise HTTPException(status_code=404, detail="Không tìm thấy thiết bị")
    sent_date = _parse_date(payload.sentDate)
    if not sent_date:
        raise HTTPException(status_code=422, detail="Ngày gửi bảo hành là bắt buộc")
    row = AssetWarrantyCase(
        asset_id=asset_id,
        sent_date=sent_date,
        provider=_clean(payload.provider),
        issue=_clean(payload.issue),
        notes=_clean(payload.notes),
    )
    db.add(row)
    try:
        db.commit()
        db.refresh(row)
    except IntegrityError as exc:
        db.rollback()
        raise HTTPException(status_code=409, detail="Thiết bị đang có một đợt bảo hành chưa kết thúc") from exc
    return _serialize_warranty_case(row)


@router.patch("/assets/{asset_id}/warranty-cases/{case_id}")
def return_from_warranty(asset_id: uuid.UUID, case_id: uuid.UUID, payload: WarrantyCaseReturnRequest, _admin: str = Depends(require_admin), db: Session = Depends(get_db)):
    row = db.scalar(
        select(AssetWarrantyCase).where(
            AssetWarrantyCase.id == case_id, AssetWarrantyCase.asset_id == asset_id
        )
    )
    if not row:
        raise HTTPException(status_code=404, detail="Không tìm thấy đợt bảo hành")
    if row.returned_date:
        raise HTTPException(status_code=409, detail="Đợt bảo hành này đã được kết thúc")
    returned_date = _parse_date(payload.returnedDate)
    if not returned_date:
        raise HTTPException(status_code=422, detail="Ngày nhận lại là bắt buộc")
    if returned_date < row.sent_date:
        raise HTTPException(status_code=422, detail="Ngày nhận lại không thể trước ngày gửi")
    row.returned_date = returned_date
    row.resolution = _clean(payload.resolution)
    if payload.notes is not None:
        row.notes = _clean(payload.notes)
    db.commit()
    db.refresh(row)
    return _serialize_warranty_case(row)
