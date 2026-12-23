from typing import Annotated

from fastapi import APIRouter, Depends

from app.auth import CurrentUser, get_current_user
from app.schemas import DeadlineCalculation, DeadlineCalculationRequest, SkippedDay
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
