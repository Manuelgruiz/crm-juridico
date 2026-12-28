"""What the keep-alive workflow and the deployment guide rely on."""

import pytest
from fastapi.testclient import TestClient
from pydantic_settings import SettingsError

from app.config import Settings
from app.main import app


def test_health_needs_no_token():
    response = TestClient(app).get("/api/health")
    assert response.status_code == 200
    assert response.json() == {"status": "ok"}


def test_deadlines_require_a_bearer_token():
    response = TestClient(app).get("/api/deadlines")
    assert response.status_code == 401
    assert response.json() == {"detail": "Not authenticated"}


def test_cors_origins_is_a_json_list(monkeypatch):
    monkeypatch.setenv("CORS_ORIGINS", '["https://crm.example.com"]')
    assert Settings().cors_origins == ["https://crm.example.com"]


def test_cors_origins_as_plain_string_is_rejected(monkeypatch):
    monkeypatch.setenv("CORS_ORIGINS", "https://crm.example.com")
    with pytest.raises(SettingsError):
        Settings()
