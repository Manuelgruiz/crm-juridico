"""Client cards. All queries run under the caller's RLS context (see app.db)."""

from psycopg import errors

from app.db import Db
from app.errors import Conflict, NotFound
from app.schemas import Client, ClientCreate, ClientUpdate

COLUMNS = "id::text, kind, full_name, tax_id, email, phone, address, notes, created_at, updated_at"


def search_clients(db: Db, query: str = "", limit: int = 50) -> list[Client]:
    pattern = f"%{query.strip()}%"
    rows = db.conn.execute(
        f"""
        select {COLUMNS} from public.clients
        where %(q)s = '%%%%'
           or unaccent(full_name) ilike unaccent(%(q)s)
           or tax_id ilike %(q)s or email ilike %(q)s or phone ilike %(q)s
        order by full_name
        limit %(limit)s
        """,
        {"q": pattern, "limit": limit},
    ).fetchall()
    return [Client(**row) for row in rows]


def get_client(db: Db, client_id: str) -> Client:
    row = db.conn.execute(
        f"select {COLUMNS} from public.clients where id::text = %s", (client_id,)
    ).fetchone()
    if row is None:
        raise NotFound("Client not found")
    return Client(**row)


def create_client(db: Db, data: ClientCreate) -> Client:
    fields = data.model_dump()
    try:
        with db.conn.transaction():
            row = db.conn.execute(
                f"""
                insert into public.clients (firm_id, kind, full_name, tax_id, email, phone, address, notes)
                values (%(firm_id)s, %(kind)s, %(full_name)s, %(tax_id)s, %(email)s, %(phone)s, %(address)s, %(notes)s)
                returning {COLUMNS}
                """,
                {**fields, "firm_id": db.firm_id},
            ).fetchone()
    except errors.UniqueViolation:
        raise Conflict("A client with this tax ID already exists") from None
    return Client(**row)


def update_client(db: Db, client_id: str, data: ClientUpdate) -> Client:
    changes = data.model_dump(exclude_unset=True)
    if not changes:
        return get_client(db, client_id)
    assignments = ", ".join(f"{column} = %({column})s" for column in changes)
    try:
        with db.conn.transaction():
            row = db.conn.execute(
                f"update public.clients set {assignments} where id::text = %(id)s returning {COLUMNS}",
                {**changes, "id": client_id},
            ).fetchone()
    except errors.UniqueViolation:
        raise Conflict("A client with this tax ID already exists") from None
    if row is None:
        raise NotFound("Client not found")
    return Client(**row)
