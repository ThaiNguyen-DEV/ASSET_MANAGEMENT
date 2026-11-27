import re
import unicodedata
import uuid
from calendar import monthrange
from datetime import date, datetime, timezone
from decimal import Decimal, InvalidOperation

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import and_, func, select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.db import SessionLocal
from app.models import Asset, AssetCategory, AssetQrCode, Department, Location
from app.schemas import AssetImportRequest, AssetPayload, CatalogDeletePayload, CatalogPayload, CatalogRenamePayload, LoginRequest, LoginResponse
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


def _code_segment(value: str | None) -> str:
    text = unicodedata.normalize("NFD", value or "")
    text = "".join(char for char in text if unicodedata.category(char) != "Mn")
    text = text.replace("đ", "d").replace("Đ", "D")
    return re.sub(r"[^A-Z0-9]+", "-", text.upper()).strip("-")


def _generated_asset_code(db: Session, department: Department | None, category: AssetCategory | None, asset_id: uuid.UUID) -> str | None:
    if not department or not category:
        return None
    department_key = _code_segment(department.code or department.name)
    category_key = _code_segment(category.code or category.name)
    if not department_key or not category_key:
        return None
    existing_count = db.scalar(select(func.count(Asset.id)).where(Asset.category_id == category.id)) or 0
    next_number = db.scalar(
        update(AssetCategory)
        .where(AssetCategory.id == category.id)
        .values(next_asset_number=func.greatest(AssetCategory.next_asset_number, existing_count) + 1)
        .returning(AssetCategory.next_asset_number)
    )
    return f"MRN-{department_key}-{category_key}-{next_number:03d}-{asset_id}".upper()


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
    values = [payload.name, payload.department or "", payload.location or "", payload.model or "", payload.quantity if payload.quantity is not None else ""]
    return "|".join(str(value).strip().casefold() for value in values)


def _row_identity(db: Session, row: Asset) -> str:
    department = db.get(Department, row.department_id) if row.department_id else None
    location = db.get(Location, row.location_id) if row.location_id else None
    values = [row.asset_name, department.name if department else "", location.name if location else "", row.model or "", row.quantity if row.quantity is not None else ""]
    return "|".join(str(value).strip().casefold() for value in values)


def _apply_payload(db: Session, payload: AssetPayload, row: Asset | None = None) -> Asset:
    row = row or Asset(id=payload.id or uuid.uuid4(), asset_name=payload.name.strip())
    department = _get_or_create_name(db, Department, payload.department)
    location = _get_or_create_name(db, Location, payload.location)
    category = _get_or_create_name(db, AssetCategory, payload.category)

    incoming_code = _asset_code(payload, row.id)
    if not incoming_code and not row.asset_code:
        incoming_code = _generated_asset_code(db, department, category, row.id)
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
            raise HTTPException(status_code=422, detail="Giá trị tài sản không hợp lệ") from exc
        if price < 0:
            raise HTTPException(status_code=422, detail="Giá trị tài sản không được âm")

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
    row.warranty_type = "duration" if duration else ("unknown" if not warranty or warranty.casefold() == "không rõ" else "other")
    row.warranty_duration_months = duration
    row.warranty_start_date = start_date if duration else None
    row.warranty_end_date = end_date
    row.warranty_term_raw = warranty
    row.source_data = payload.sourceData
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


def _serialize(row: Asset, department: str | None, location: str | None, category: str | None, token: uuid.UUID | None) -> dict:
    return {
        "id": str(row.id), "token": str(token or ""), "stt": row.source_stt or "",
        "name": row.asset_name, "department": department or "", "location": location or "",
        "userTitle": row.user_position or "", "assetCode": row.asset_code or "", "labelCode": row.asset_code or "",
        "model": row.model or "", "quantity": row.quantity if row.quantity is not None else "",
        "inUseDate": row.in_service_date.isoformat() if row.in_service_date else "",
        "invoiceDate": row.invoice_date.isoformat() if row.invoice_date else "",
        "value": str(row.purchase_price) if row.purchase_price is not None else "",
        "warranty": row.warranty_term_raw or "", "category": category or "", "sourceData": row.source_data,
    }


def _asset_query(db: Session, where=None):
    stmt = select(Asset, Department.name, Location.name, AssetCategory.name, AssetQrCode.qr_token)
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
    _ensure_qr(db, row, payload.token if is_new else None)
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
        raise HTTPException(status_code=404, detail="Không tìm thấy tài sản")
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
        raise HTTPException(status_code=409, detail="Mã tài sản hoặc dữ liệu danh mục đã tồn tại") from exc


@router.put("/assets/{asset_id}")
def update_asset(asset_id: uuid.UUID, payload: AssetPayload, _admin: str = Depends(require_admin), db: Session = Depends(get_db)):
    row = db.scalar(select(Asset).where(Asset.id == asset_id, Asset.deleted_at.is_(None)))
    if not row:
        raise HTTPException(status_code=404, detail="Không tìm thấy tài sản")
    try:
        _apply_payload(db, payload, row)
        db.flush()
        _ensure_qr(db, row)
        db.commit()
        return _serialize(*db.execute(_asset_query(db, Asset.id == row.id)).one())
    except IntegrityError as exc:
        db.rollback()
        raise HTTPException(status_code=409, detail="Mã tài sản hoặc dữ liệu danh mục đã tồn tại") from exc


@router.delete("/assets/{asset_id}", status_code=204)
def delete_asset(asset_id: uuid.UUID, _admin: str = Depends(require_admin), db: Session = Depends(get_db)):
    row = db.scalar(select(Asset).where(Asset.id == asset_id, Asset.deleted_at.is_(None)))
    if not row:
        raise HTTPException(status_code=404, detail="Không tìm thấy tài sản")
    row.deleted_at = datetime.now(timezone.utc)
    for qr in db.scalars(select(AssetQrCode).where(AssetQrCode.asset_id == row.id, AssetQrCode.revoked_at.is_(None))):
        qr.revoked_at = datetime.now(timezone.utc)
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
                _apply_payload(db, item, row)
                row.deleted_at = None
                _ensure_qr(db, row)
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
        raise HTTPException(status_code=409, detail="Import bị trùng mã tài sản hoặc dữ liệu danh mục") from exc
    return {"added": added, "updated": updated, "skipped": skipped}


@router.get("/catalogs")
def list_catalogs(_admin: str = Depends(require_admin), db: Session = Depends(get_db)):
    return {
        "departments": list(db.scalars(select(Department.name).where(Department.is_active.is_(True)).order_by(Department.name))),
        "locations": list(db.scalars(select(Location.name).where(Location.is_active.is_(True)).order_by(Location.name))),
        "categories": list(db.scalars(select(AssetCategory.name).where(AssetCategory.is_active.is_(True)).order_by(AssetCategory.name))),
    }


_CATALOGS = {"departments": Department, "locations": Location, "categories": AssetCategory}


@router.post("/catalogs/{kind}", status_code=201)
def add_catalog(kind: str, payload: CatalogPayload, _admin: str = Depends(require_admin), db: Session = Depends(get_db)):
    model = _CATALOGS.get(kind)
    if not model:
        raise HTTPException(status_code=404, detail="Danh mục không hợp lệ")
    name = payload.name.strip()
    if db.scalar(select(model.id).where(model.name.ilike(name))):
        return {"name": name}
    db.add(model(name=name))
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
    row.name = payload.newName.strip()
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
    column = {Department: Asset.department_id, Location: Asset.location_id, AssetCategory: Asset.category_id}[model]
    if db.scalar(select(Asset.id).where(column == row.id).limit(1)):
        raise HTTPException(status_code=409, detail="Không thể xóa danh mục đang được tài sản sử dụng")
    db.delete(row)
    db.commit()
    return {"deleted": True}
