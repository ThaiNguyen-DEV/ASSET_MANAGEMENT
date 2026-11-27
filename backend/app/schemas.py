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
    model: str | None = Field(default=None, max_length=200)
    quantity: int | str | None = None
    inUseDate: str | None = None
    invoiceDate: str | None = None
    value: Decimal | str | int | float | None = None
    warranty: str | None = None
    category: str | None = Field(default=None, max_length=120)
    sourceData: dict[str, Any] | None = None


class AssetImportRequest(BaseModel):
    mode: str = Field(pattern="^(merge|update|replace)$")
    assets: list[AssetPayload]


class CatalogPayload(BaseModel):
    name: str = Field(min_length=1, max_length=200)


class CatalogRenamePayload(BaseModel):
    oldName: str = Field(min_length=1, max_length=200)
    newName: str = Field(min_length=1, max_length=200)


class CatalogDeletePayload(BaseModel):
    name: str = Field(min_length=1, max_length=200)
