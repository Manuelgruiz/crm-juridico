"""Test database: a throwaway local Postgres with the Supabase stand-ins and every migration.

Requires local Postgres binaries (initdb, pg_ctl). Tests that use `db_url` are skipped
when they are missing.
"""

import os
import shutil
import subprocess
import tempfile
from pathlib import Path

import psycopg
import pytest
from fastapi.testclient import TestClient

from app.auth import CurrentUser, get_current_user
from app.config import Settings, get_settings
from app.db import close_pools
from app.main import app

REPO = Path(__file__).resolve().parents[2]
PORT = 54998

FIRM_A = "aaaaaaaa-1111-0000-0000-000000000000"
FIRM_B = "bbbbbbbb-1111-0000-0000-000000000000"
USER_A = "aaaaaaaa-0000-0000-0000-000000000001"
USER_B = "bbbbbbbb-0000-0000-0000-000000000002"
USER_NO_FIRM = "cccccccc-0000-0000-0000-000000000003"


@pytest.fixture(scope="session")
def db_url():
    if not shutil.which("initdb"):
        # In CI a missing Postgres must fail, never silently skip the database tests.
        if os.environ.get("CI"):
            pytest.fail("Postgres binaries (initdb, pg_ctl) not found on PATH in CI")
        pytest.skip("local Postgres binaries not available")
    tmp = Path(tempfile.mkdtemp())
    data = tmp / "data"
    subprocess.run(["initdb", "-D", data, "-U", "postgres", "-A", "trust"], check=True, capture_output=True)
    subprocess.run(
        ["pg_ctl", "-D", data, "-o", f"-p {PORT} -k {tmp} -c listen_addresses=''", "-l", tmp / "log", "-w", "start"],
        check=True,
        capture_output=True,
    )
    url = f"postgresql://postgres@/postgres?host={tmp}&port={PORT}"
    try:
        scripts = [REPO / "supabase/tests/stub_supabase.sql", *sorted((REPO / "supabase/migrations").glob("*.sql"))]
        with psycopg.connect(url, autocommit=True) as conn:
            for script in scripts:
                conn.execute(script.read_text())
        yield url
    finally:
        close_pools()
        subprocess.run(["pg_ctl", "-D", data, "stop", "-m", "fast"], capture_output=True)
        shutil.rmtree(tmp, ignore_errors=True)


@pytest.fixture
def seeded_db(db_url):
    """Two firms with one member each, plus a user with no firm. Business tables start empty."""
    with psycopg.connect(db_url, autocommit=True) as conn:
        conn.execute("truncate public.firms, auth.users cascade")
        conn.execute(
            "insert into auth.users (id, email) values (%s, 'a@demo.es'), (%s, 'b@demo.es'), (%s, 'c@demo.es')",
            (USER_A, USER_B, USER_NO_FIRM),
        )
        conn.execute(
            "insert into public.firms (id, name) values (%s, 'Despacho A'), (%s, 'Despacho B')", (FIRM_A, FIRM_B)
        )
        conn.execute(
            "insert into public.firm_members (firm_id, user_id, full_name) values (%s, %s, 'Ana'), (%s, %s, 'Bea')",
            (FIRM_A, USER_A, FIRM_B, USER_B),
        )
    return db_url


@pytest.fixture
def api(seeded_db):
    """`api(user_id)` returns a TestClient authenticated as that user."""
    app.dependency_overrides[get_settings] = lambda: Settings(database_url=seeded_db)

    def as_user(user_id: str) -> TestClient:
        app.dependency_overrides[get_current_user] = lambda: CurrentUser(
            id=user_id, email=f"{user_id[:1]}@demo.es", access_token="test"
        )
        return TestClient(app)

    yield as_user
    app.dependency_overrides.clear()


def count_rows(db_url: str, table: str) -> int:
    with psycopg.connect(db_url) as conn:
        return conn.execute(f"select count(*) from public.{table}").fetchone()[0]
