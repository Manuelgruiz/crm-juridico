import time

import jwt
import pytest
from cryptography.hazmat.primitives.asymmetric import ec
from fastapi.testclient import TestClient

from app.auth import get_key_resolver
from app.config import Settings, get_settings
from app.main import app

SUPABASE_URL = "https://example.supabase.co"
ISSUER = f"{SUPABASE_URL}/auth/v1"
USER_ID = "11111111-1111-1111-1111-111111111111"

signing_key = ec.generate_private_key(ec.SECP256R1())
other_key = ec.generate_private_key(ec.SECP256R1())


def make_token(key=signing_key, **overrides) -> str:
    now = int(time.time())
    claims = {
        "sub": USER_ID,
        "email": "abogada@despacho-demo.es",
        "aud": "authenticated",
        "iss": ISSUER,
        "iat": now,
        "exp": now + 3600,
        "role": "authenticated",
    }
    claims.update(overrides)
    return jwt.encode(claims, key, algorithm="ES256")


@pytest.fixture
def client():
    app.dependency_overrides[get_settings] = lambda: Settings(supabase_url=SUPABASE_URL)
    app.dependency_overrides[get_key_resolver] = lambda: (lambda token: signing_key.public_key())
    yield TestClient(app)
    app.dependency_overrides.clear()


def test_health_is_public(client):
    response = client.get("/api/health")
    assert response.status_code == 200
    assert response.json() == {"status": "ok"}


def test_me_without_token_is_rejected(client):
    response = client.get("/api/me")
    assert response.status_code == 401
    assert response.json() == {"detail": "Not authenticated"}


def test_me_with_valid_token_returns_user(client):
    response = client.get("/api/me", headers={"Authorization": f"Bearer {make_token()}"})
    assert response.status_code == 200
    assert response.json() == {"id": USER_ID, "email": "abogada@despacho-demo.es"}


@pytest.mark.parametrize(
    ("token", "detail"),
    [
        (make_token(key=other_key), "Invalid token"),
        (make_token(exp=int(time.time()) - 10), "Token expired"),
        (make_token(aud="anon"), "Invalid token"),
        (make_token(iss="https://evil.example/auth/v1"), "Invalid token"),
        ("not-a-jwt", "Invalid token"),
    ],
    ids=["wrong-signature", "expired", "wrong-audience", "wrong-issuer", "malformed"],
)
def test_me_with_bad_token_is_rejected(client, token, detail):
    response = client.get("/api/me", headers={"Authorization": f"Bearer {token}"})
    assert response.status_code == 401
    assert response.json() == {"detail": detail}
