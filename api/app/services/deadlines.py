"""Deadlines, tasks and hearings stored on a matter. Runs under the caller's RLS context."""

from datetime import date

from app.db import Db
from app.errors import NotFound
from app.schemas import Deadline, DeadlineCreate, DeadlineStatus, DeadlineUpdate
from app.services.matters import get_matter

SELECT = """
    select d.id::text, d.matter_id::text, m.reference as matter_reference, m.title as matter_title,
           c.full_name as client_name, d.kind, d.title, d.due_on, d.notified_on, d.business_days,
           d.source_document_id::text, d.status, d.created_at
    from public.deadlines d
    join public.matters m on m.id = d.matter_id
    join public.clients c on c.id = d.client_id
"""


def list_deadlines(
    db: Db,
    matter_id: str | None = None,
    status: DeadlineStatus | None = None,
    until: date | None = None,
    limit: int = 200,
) -> list[Deadline]:
    rows = db.conn.execute(
        SELECT
        + """
        where (%(matter_id)s::text is null or d.matter_id::text = %(matter_id)s)
          and (%(status)s::text is null or d.status = %(status)s)
          and (%(until)s::date is null or d.due_on <= %(until)s)
        order by d.due_on, d.created_at
        limit %(limit)s
        """,
        {"matter_id": matter_id, "status": status, "until": until, "limit": limit},
    ).fetchall()
    return [Deadline(**row) for row in rows]


def get_deadline(db: Db, deadline_id: str) -> Deadline:
    row = db.conn.execute(SELECT + " where d.id::text = %s", (deadline_id,)).fetchone()
    if row is None:
        raise NotFound("Deadline not found")
    return Deadline(**row)


def create_deadline(db: Db, data: DeadlineCreate) -> Deadline:
    matter = get_matter(db, data.matter_id)  # 404 for unknown or foreign matters
    row = db.conn.execute(
        """
        insert into public.deadlines
          (firm_id, client_id, matter_id, kind, title, due_on, notified_on, business_days,
           source_document_id, created_by)
        values (%(firm_id)s, %(client_id)s, %(matter_id)s, %(kind)s, %(title)s, %(due_on)s, %(notified_on)s,
                %(business_days)s, %(source_document_id)s, %(created_by)s)
        returning id::text
        """,
        {
            **data.model_dump(),
            "firm_id": db.firm_id,
            "client_id": matter.client_id,
            "created_by": db.user.id,
        },
    ).fetchone()
    return get_deadline(db, row["id"])


def update_deadline(db: Db, deadline_id: str, data: DeadlineUpdate) -> Deadline:
    changes = data.model_dump(exclude_unset=True)
    if changes:
        assignments = ", ".join(f"{column} = %({column})s" for column in changes)
        row = db.conn.execute(
            f"update public.deadlines set {assignments} where id::text = %(id)s returning id",
            {**changes, "id": deadline_id},
        ).fetchone()
        if row is None:
            raise NotFound("Deadline not found")
    return get_deadline(db, deadline_id)
