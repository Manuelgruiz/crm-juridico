from datetime import date
from typing import Annotated

from fastapi import APIRouter, Depends, Query, status

from app.auth import CurrentUser, get_current_user
from app.db import DbDep
from app.schemas import (
    Deadline,
    DeadlineCalculation,
    DeadlineCalculationRequest,
    DeadlineCreate,
    DeadlineStatus,
    DeadlineUpdate,
    SkippedDay,
)
from app.services import deadlines
from app.services.deadlines_calc import calculate_deadline

router = APIRouter(prefix="/api/deadlines")


@router.post("/calculate", response_model=DeadlineCalculation)
def calculate(body: DeadlineCalculationRequest, _: Annotated[CurrentUser, Depends(get_current_user)]):
    result = calculate_deadline(**body.model_dump())
    return DeadlineCalculation(
        due_on=result.due_on,
        grace_until=result.grace_until,
        skipped=[SkippedDay(date=day, reason=reason) for day, reason in result.skipped],
        rules_applied=result.rules_applied,
    )


@router.get("", response_model=list[Deadline])
def list_deadlines(
    db: DbDep,
    matter_id: str | None = None,
    status: DeadlineStatus | None = None,
    until: date | None = None,
    limit: int = Query(200, ge=1, le=500),
):
    return deadlines.list_deadlines(db, matter_id, status, until, limit)


@router.post("", response_model=Deadline, status_code=status.HTTP_201_CREATED)
def create_deadline(db: DbDep, body: DeadlineCreate):
    return deadlines.create_deadline(db, body)


@router.patch("/{deadline_id}", response_model=Deadline)
def update_deadline(db: DbDep, deadline_id: str, body: DeadlineUpdate):
    return deadlines.update_deadline(db, deadline_id, body)
