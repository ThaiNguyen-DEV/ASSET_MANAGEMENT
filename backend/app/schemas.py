from decimal import Decimal
from typing import Any
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field


class LoginRequest(BaseModel):
    username: str = Field(min_length=1, max_length=100)
    password: str = Field(min_length=1, max_length=256)


class LoginResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    expires_in: int


class AssetPayload(BaseModel):
    model_config = ConfigDict(extra="ignore")

    id: UUID | None = None
    token: UUID | None = None
    stt: str | None = None
    name: str = Field(min_length=1, max_length=300)
    department: str | None = Field(default=None, max_length=150)
    location: str | None = Field(default=None, max_length=200)
    userTitle: str | None = Field(default=None, max_length=150)
    assetCode: str | None = Field(default=None, max_length=250)
    labelCode: str | None = Field(default=None, max_length=250)
    labelRequired: bool = True
    model: str | None = Field(default=None, max_length=200)
    quantity: int | str | None = None
    inUseDate: str | None = None
    invoiceDate: str | None = None
    value: Decimal | str | int | float | None = None
    warranty: str | None = None
    supplier: str | None = Field(default=None, max_length=200)
    notes: str | None = Field(default=None, max_length=10000)
    category: str | None = Field(default=None, max_length=120)
    categoryGroup: str | None = Field(default=None, max_length=120)
    sourceData: dict[str, Any] | None = None


class AssetImportRequest(BaseModel):
    mode: str = Field(pattern="^(merge|update|replace)$")
    assets: list[AssetPayload]


class CatalogPayload(BaseModel):
    name: str = Field(min_length=1, max_length=200)
    categoryGroup: str | None = Field(default=None, max_length=120)


class CatalogRenamePayload(BaseModel):
    oldName: str = Field(min_length=1, max_length=200)
    newName: str = Field(min_length=1, max_length=200)


class CatalogDeletePayload(BaseModel):
    name: str = Field(min_length=1, max_length=200)


class AssetBulkCreateRequest(AssetPayload):
    count: int = Field(ge=1, le=100000)


class WarehouseItemPayload(BaseModel):
    name: str = Field(min_length=1, max_length=300)
    category: str | None = Field(default=None, max_length=120)
    categoryGroup: str | None = Field(default=None, max_length=120)
    model: str | None = Field(default=None, max_length=200)
    cabinetName: str | None = Field(default=None, max_length=120)
    floorName: str | None = Field(default=None, max_length=120)
    storageSection: str | None = Field(default=None, max_length=120)
    packName: str | None = Field(default=None, max_length=120)
    specifications: str | None = Field(default=None, max_length=4000)
    notes: str | None = Field(default=None, max_length=10000)
    supplier: str | None = Field(default=None, max_length=200)
    unitName: str | None = Field(default=None, max_length=40)
    usageLocation: str | None = Field(default=None, max_length=200)
    imageData: str | None = Field(default=None, max_length=6_000_000)
    quantity: int = Field(ge=0, le=100000)
    value: Decimal | str | int | float | None = None


class WarehouseIssueRequest(BaseModel):
    count: int = Field(ge=1, le=1000000)
    recipientName: str = Field(min_length=1, max_length=200)
    department: str | None = Field(default=None, max_length=150)
    location: str | None = Field(default=None, max_length=200)
    inUseDate: str | None = None


class WarehouseImportRequest(BaseModel):
    items: list[WarehouseItemPayload]


class WarrantyCaseCreateRequest(BaseModel):
    sentDate: str = Field(min_length=1, max_length=10)
    provider: str | None = Field(default=None, max_length=200)
    issue: str | None = None
    notes: str | None = None


class WarrantyCaseReturnRequest(BaseModel):
    returnedDate: str = Field(min_length=1, max_length=10)
    resolution: str | None = None
    notes: str | None = None
