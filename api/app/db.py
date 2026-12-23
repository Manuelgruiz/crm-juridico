"""Per-request database access with Row Level Security.

Every request runs in one transaction that first switches to the `authenticated`
role and publishes the caller's JWT claims, exactly as Supabase's REST layer does.
From then on Postgres RLS decides what the request can read or write, so a bug in a
query cannot leak another firm's data. The transaction commits when the endpoint
succeeds and rolls back on any error.
"""

import json
from collections.abc import Iterator
from dataclasses import dataclass
from typing import Annotated, Any

from fastapi import Depends, HTTPException, status
from psycopg import Connection
from psycopg.rows import dict_row
from psycopg_pool import ConnectionPool

from app.auth import CurrentUser, get_current_user
from app.config import Settings, get_settings

_pools: dict[str, ConnectionPool] = {}


def _pool(url: str) -> ConnectionPool:
    if url not in _pools:
        # prepare_threshold=None keeps it compatible with transaction-mode poolers.
        _pools[url] = ConnectionPool(
            url, min_size=0, max_size=5, open=True, kwargs={"row_factory": dict_row, "prepare_threshold": None}
        )
    return _pools[url]


def close_pools() -> None:
    for pool in _pools.values():
        pool.close()
    _pools.clear()


@dataclass(frozen=True)
class Db:
    conn: Connection[dict[str, Any]]
    firm_id: str
    user: CurrentUser


def get_db(
    user: Annotated[CurrentUser, Depends(get_current_user)],
    settings: Annotated[Settings, Depends(get_settings)],
) -> Iterator[Db]:
    if not settings.database_url:
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, "Database is not configured")

    with _pool(settings.database_url).connection() as conn, conn.transaction():
        claims = json.dumps({"sub": user.id, "email": user.email, "role": "authenticated"})
        conn.execute(
            "select set_config('request.jwt.claims', %s, true), set_config('request.jwt.claim.sub', %s, true)",
            (claims, user.id),
        )
        conn.execute("set local role authenticated")

        membership = conn.execute(
            "select firm_id::text from public.firm_members where user_id = %s order by created_at limit 1",
            (user.id,),
        ).fetchone()
        if membership is None:
            raise HTTPException(status.HTTP_403_FORBIDDEN, "User is not a member of any firm")

        yield Db(conn=conn, firm_id=membership["firm_id"], user=user)


DbDep = Annotated[Db, Depends(get_db)]
