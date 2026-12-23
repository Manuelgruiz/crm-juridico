"""Supabase session verification.

The browser signs in with Supabase Auth and sends its access token as a Bearer token.
We verify it against the project's public signing keys (JWKS), so the API never holds
a shared secret. The verified token is later forwarded to Supabase so Row Level
Security applies to every query made on the user's behalf.
"""

from collections.abc import Callable
from dataclasses import dataclass
from functools import lru_cache
from typing import Annotated, Any

import jwt
from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

from app.config import Settings, get_settings

KeyResolver = Callable[[str], Any]

bearer = HTTPBearer(auto_error=False)


@dataclass(frozen=True)
class CurrentUser:
    id: str
    email: str | None
    access_token: str


@lru_cache
def _jwks_client(jwks_url: str) -> jwt.PyJWKClient:
    return jwt.PyJWKClient(jwks_url, cache_keys=True, lifespan=3600)


def get_key_resolver(settings: Annotated[Settings, Depends(get_settings)]) -> KeyResolver:
    # Built lazily so requests without a token get a 401, never a configuration error.
    return lambda token: _jwks_client(settings.jwks_url).get_signing_key_from_jwt(token).key


def _unauthorized(detail: str) -> HTTPException:
    return HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail=detail,
        headers={"WWW-Authenticate": "Bearer"},
    )


def get_current_user(
    credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(bearer)],
    settings: Annotated[Settings, Depends(get_settings)],
    resolve_key: Annotated[KeyResolver, Depends(get_key_resolver)],
) -> CurrentUser:
    if credentials is None:
        raise _unauthorized("Not authenticated")

    token = credentials.credentials
    try:
        claims = jwt.decode(
            token,
            resolve_key(token),
            algorithms=["ES256", "RS256"],
            audience=settings.jwt_audience,
            issuer=settings.jwt_issuer,
            options={"require": ["exp", "sub", "aud", "iss"]},
        )
    except jwt.ExpiredSignatureError:
        raise _unauthorized("Token expired") from None
    except (jwt.PyJWTError, ValueError):
        raise _unauthorized("Invalid token") from None

    return CurrentUser(id=claims["sub"], email=claims.get("email"), access_token=token)
