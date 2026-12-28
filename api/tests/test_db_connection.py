import logging
import time

from fastapi.testclient import TestClient

from app.auth import CurrentUser, get_current_user
from app.config import Settings, get_settings
from app.main import app

BAD_URL = "postgresql://nobody:s3cr3t-pass@127.0.0.1:1/postgres"


def test_unreachable_database_fails_fast_with_a_clear_503(caplog):
    app.dependency_overrides[get_settings] = lambda: Settings(database_url=BAD_URL)
    app.dependency_overrides[get_current_user] = lambda: CurrentUser(id="u", email=None, access_token="t")
    try:
        started = time.monotonic()
        with caplog.at_level(logging.ERROR):
            response = TestClient(app).get("/api/clients")
        elapsed = time.monotonic() - started
    finally:
        app.dependency_overrides.clear()

    assert response.status_code == 503
    assert response.json() == {"detail": "Database unavailable"}
    assert elapsed < 12
    assert "Database connection failed" in caplog.text
    assert "s3cr3t-pass" not in caplog.text
