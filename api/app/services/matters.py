"""Matters (expedientes). All queries run under the caller's RLS context (see app.db)."""

from app.db import Db
from app.errors import NotFound
from app.schemas import Matter, MatterCreate, MatterStatus, MatterUpdate
from app.services.clients import get_client

SELECT = """
    select m.id::text, m.client_id::text, c.full_name as client_name, m.reference, m.title, m.area,
           m.status, m.court, m.case_number, m.opposing_party, m.description, m.opened_on, m.updated_at
    from public.matters m
    join public.clients c on c.id = m.client_id
"""


def search_matters(
    db: Db, query: str = "", client_id: str | None = None, status: MatterStatus | None = None, limit: int = 100
) -> list[Matter]:
    rows = db.conn.execute(
        SELECT
        + """
        where (%(client_id)s::text is null or m.client_id::text = %(client_id)s)
          and (%(status)s::text is null or m.status = %(status)s)
          and (%(q)s = '%%%%'
               or unaccent(m.title) ilike unaccent(%(q)s)
               or unaccent(c.full_name) ilike unaccent(%(q)s)
               or m.reference ilike %(q)s or m.case_number ilike %(q)s
               or unaccent(coalesce(m.opposing_party, '')) ilike unaccent(%(q)s))
        order by m.updated_at desc
        limit %(limit)s
        """,
        {"q": f"%{query.strip()}%", "client_id": client_id, "status": status, "limit": limit},
    ).fetchall()
    return [Matter(**row) for row in rows]


def get_matter(db: Db, matter_id: str) -> Matter:
    row = db.conn.execute(SELECT + " where m.id::text = %s", (matter_id,)).fetchone()
    if row is None:
        raise NotFound("Matter not found")
    return Matter(**row)


def _next_reference(db: Db) -> str:
    # Serialise numbering per firm for the rest of the transaction.
    db.conn.execute("select pg_advisory_xact_lock(hashtext(%s))", (f"matter-ref:{db.firm_id}",))
    row = db.conn.execute(
        """
        select extract(year from current_date)::int as year,
               coalesce(max(split_part(reference, '/', 2)::int), 0) + 1 as next
        from public.matters
        where firm_id = %s and reference like extract(year from current_date)::int || '/%%'
        """,
        (db.firm_id,),
    ).fetchone()
    return f"{row['year']}/{row['next']:04d}"


def create_matter(db: Db, data: MatterCreate) -> Matter:
    get_client(db, data.client_id)  # 404 when the client is unknown or belongs to another firm
    row = db.conn.execute(
        """
        insert into public.matters
          (firm_id, client_id, reference, title, area, court, case_number, opposing_party, description)
        values (%(firm_id)s, %(client_id)s, %(reference)s, %(title)s, %(area)s, %(court)s, %(case_number)s,
                %(opposing_party)s, %(description)s)
        returning id::text
        """,
        {**data.model_dump(), "firm_id": db.firm_id, "reference": _next_reference(db)},
    ).fetchone()
    return get_matter(db, row["id"])


def update_matter(db: Db, matter_id: str, data: MatterUpdate) -> Matter:
    changes = data.model_dump(exclude_unset=True)
    if changes:
        assignments = ", ".join(f"{column} = %({column})s" for column in changes)
        row = db.conn.execute(
            f"update public.matters set {assignments} where id::text = %(id)s returning id",
            {**changes, "id": matter_id},
        ).fetchone()
        if row is None:
            raise NotFound("Matter not found")
    return get_matter(db, matter_id)
