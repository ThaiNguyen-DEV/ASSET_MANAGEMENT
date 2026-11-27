import base64
import hashlib
import hmac
import json
import os
import time

from fastapi import Header, HTTPException


TOKEN_TTL_SECONDS = 8 * 60 * 60


def _secret() -> bytes:
    value = os.getenv("CARO_TOKEN_SECRET", "")
    if len(value) < 32:
        raise HTTPException(status_code=503, detail="Admin authentication is not configured")
    return value.encode("utf-8")


def authenticate(username: str, password: str) -> str | None:
    expected_user = os.getenv("CARO_ADMIN_USERNAME", "")
    expected_password = os.getenv("CARO_ADMIN_PASSWORD", "")
    if not expected_user or not expected_password:
        return None
    if not hmac.compare_digest(username, expected_user) or not hmac.compare_digest(password, expected_password):
        return None

    payload = json.dumps({"sub": username, "exp": int(time.time()) + TOKEN_TTL_SECONDS}, separators=(",", ":")).encode()
    encoded = base64.urlsafe_b64encode(payload).rstrip(b"=")
    signature = hmac.new(_secret(), encoded, hashlib.sha256).digest()
    return encoded.decode() + "." + base64.urlsafe_b64encode(signature).rstrip(b"=").decode()


def require_admin(authorization: str | None = Header(default=None)) -> str:
    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(status_code=401, detail="Admin login required", headers={"WWW-Authenticate": "Bearer"})
    try:
        encoded, signed = authorization[7:].split(".", 1)
        expected = hmac.new(_secret(), encoded.encode(), hashlib.sha256).digest()
        supplied = base64.urlsafe_b64decode(signed + "=" * (-len(signed) % 4))
        if not hmac.compare_digest(expected, supplied):
            raise ValueError("Invalid token signature")
        payload = base64.urlsafe_b64decode(encoded + "=" * (-len(encoded) % 4))
        claims = json.loads(payload)
        if int(claims.get("exp", 0)) <= int(time.time()) or not claims.get("sub"):
            raise ValueError("Expired token")
        return str(claims["sub"])
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(status_code=401, detail="Invalid or expired admin token") from exc
