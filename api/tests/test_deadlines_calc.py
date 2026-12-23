"""Procedural deadline calculator. Expected dates were checked by hand on a 2027/2028 calendar."""

from datetime import date

import pytest
from fastapi.testclient import TestClient

from app.auth import CurrentUser, get_current_user
from app.main import app
from app.services.deadlines_calc import easter_sunday


@pytest.fixture
def client():
    app.dependency_overrides[get_current_user] = lambda: CurrentUser(id="u", email="u@demo.es", access_token="t")
    yield TestClient(app)
    app.dependency_overrides.clear()


def calc(client, **body):
    response = client.post("/api/deadlines/calculate", json=body)
    assert response.status_code == 200, response.text
    return response.json()


def skipped_dates(result):
    return {item["date"] for item in result["skipped"]}


def test_easter():
    assert easter_sunday(2027) == date(2027, 3, 28)
    assert easter_sunday(2028) == date(2028, 4, 16)


def test_business_days_skip_weekends(client):
    result = calc(client, notified_on="2027-01-11", amount=20, unit="business_days")
    assert result["due_on"] == "2027-02-08"
    assert {"2027-01-16", "2027-01-17"} <= skipped_dates(result)


def test_count_starts_the_day_after_notification_and_skips_epiphany(client):
    result = calc(client, notified_on="2027-01-04", amount=2, unit="business_days")
    assert result["due_on"] == "2027-01-07"
    assert result["skipped"] == [{"date": "2027-01-06", "reason": "Festivo nacional: Epifanía del Señor"}]


def test_good_friday_is_national_and_maundy_thursday_only_in_andalucia(client):
    national = calc(client, notified_on="2027-03-22", amount=5, unit="business_days")
    assert national["due_on"] == "2027-03-30"
    assert "2027-03-26" in skipped_dates(national)
    assert "2027-03-25" not in skipped_dates(national)

    andalucia = calc(client, notified_on="2027-03-22", amount=5, unit="business_days", region="andalucia")
    assert andalucia["due_on"] == "2027-03-31"
    assert "2027-03-25" in skipped_dates(andalucia)


def test_august_is_not_business(client):
    result = calc(client, notified_on="2027-07-27", amount=5, unit="business_days")
    assert result["due_on"] == "2027-09-02"
    august = {date(2027, 8, day).isoformat() for day in range(1, 32)}
    assert august <= skipped_dates(result)


def test_august_can_be_business_for_urgent_matters(client):
    result = calc(client, notified_on="2027-07-27", amount=5, unit="business_days", august_business=True)
    assert result["due_on"] == "2027-08-03"


def test_24_and_31_december_are_not_business(client):
    result = calc(client, notified_on="2027-12-22", amount=6, unit="business_days")
    assert result["due_on"] == "2028-01-03"
    assert {"2027-12-24", "2027-12-31"} <= skipped_dates(result)


def test_extra_local_holidays_are_honoured(client):
    result = calc(client, notified_on="2027-01-11", amount=4, unit="business_days", extra_holidays=["2027-01-13"])
    assert result["due_on"] == "2027-01-18"
    assert {"date": "2027-01-13", "reason": "Festivo local"} in result["skipped"]


def test_grace_day_after_a_friday_due_date_is_monday(client):
    result = calc(client, notified_on="2027-01-11", amount=4, unit="business_days")
    assert result["due_on"] == "2027-01-15"
    assert result["grace_until"] == "2027-01-18"


def test_month_deadline_ending_on_sunday_moves_to_monday(client):
    result = calc(client, notified_on="2027-01-28", amount=1, unit="months")
    assert result["due_on"] == "2027-03-01"


def test_month_deadline_without_that_day_ends_on_last_day_of_month(client):
    result = calc(client, notified_on="2028-01-31", amount=1, unit="months")
    assert result["due_on"] == "2028-02-29"


def test_year_deadline_runs_date_to_date(client):
    result = calc(client, notified_on="2027-03-15", amount=1, unit="years")
    assert result["due_on"] == "2028-03-15"


def test_rules_applied_are_reported(client):
    result = calc(client, notified_on="2027-07-27", amount=5, unit="business_days", region="andalucia")
    assert result["rules_applied"]
    assert any("agosto" in rule.lower() for rule in result["rules_applied"])
    assert any("Andalucía" in rule for rule in result["rules_applied"])


def test_requires_authentication():
    response = TestClient(app).post(
        "/api/deadlines/calculate", json={"notified_on": "2027-01-11", "amount": 5, "unit": "business_days"}
    )
    assert response.status_code == 401


@pytest.mark.parametrize(
    "body",
    [
        {"notified_on": "2027-01-11", "amount": 0, "unit": "business_days"},
        {"notified_on": "2027-01-11", "amount": 5, "unit": "weeks"},
        {"notified_on": "2027-01-11", "amount": 5, "unit": "business_days", "region": "murcia"},
        {"notified_on": "2027-01-11", "amount": 5, "unit": "business_days", "unexpected": True},
    ],
    ids=["amount-zero", "unknown-unit", "unknown-region", "extra-field"],
)
def test_invalid_input_is_rejected(client, body):
    assert client.post("/api/deadlines/calculate", json=body).status_code == 422
