"""Spanish procedural deadline calculator (simplified, deterministic).

Rules (LEC arts. 130, 133 and 135; LRJS art. 43):
- Business-day deadlines start counting the day after notification.
- Non-business days: Saturdays, Sundays, 24 and 31 December, national holidays,
  optional regional/local holidays and every day of August (unless the matter is urgent).
- Month and year deadlines run date to date; when that day does not exist the last day of
  the month is used, and a deadline ending on a non-business day moves to the next business day.
- "Día de gracia": a filing is still valid until 15:00 of the next business day.

Simplification: no year-specific moves of holidays that fall on a Sunday.
The AI never computes dates: it calls this function.
"""

import calendar
from dataclasses import dataclass, field
from datetime import date, timedelta
from typing import Literal

Unit = Literal["business_days", "months", "years"]
Region = Literal["andalucia"]

NATIONAL_FIXED = {
    (1, 1): "Año Nuevo",
    (1, 6): "Epifanía del Señor",
    (5, 1): "Fiesta del Trabajo",
    (8, 15): "Asunción de la Virgen",
    (10, 12): "Fiesta Nacional de España",
    (11, 1): "Todos los Santos",
    (12, 6): "Día de la Constitución",
    (12, 8): "Inmaculada Concepción",
    (12, 25): "Navidad",
}


def easter_sunday(year: int) -> date:
    """Anonymous Gregorian algorithm (Meeus/Jones/Butcher)."""
    a = year % 19
    b, c = divmod(year, 100)
    d, e = divmod(b, 4)
    f = (b + 8) // 25
    g = (b - f + 1) // 3
    h = (19 * a + b - d - g + 15) % 30
    i, k = divmod(c, 4)
    l = (32 + 2 * e + 2 * i - h - k) % 7  # noqa: E741
    m = (a + 11 * h + 22 * l) // 451
    month, day = divmod(h + l - 7 * m + 114, 31)
    return date(year, month, day + 1)


@dataclass(frozen=True)
class Calendar:
    region: Region | None = None
    extra_holidays: frozenset[date] = frozenset()
    august_business: bool = False

    def reason_not_business(self, day: date) -> str | None:
        if day in self.extra_holidays:
            return "Festivo local"
        easter = easter_sunday(day.year)
        if day == easter - timedelta(days=2):
            return "Festivo nacional: Viernes Santo"
        if (day.month, day.day) in NATIONAL_FIXED:
            return f"Festivo nacional: {NATIONAL_FIXED[(day.month, day.day)]}"
        if self.region == "andalucia":
            if day == easter - timedelta(days=3):
                return "Festivo en Andalucía: Jueves Santo"
            if (day.month, day.day) == (2, 28):
                return "Festivo en Andalucía: Día de Andalucía"
        if day.month == 12 and day.day in (24, 31):
            return "Inhábil procesal: 24 y 31 de diciembre"
        if day.month == 8 and not self.august_business:
            return "Inhábil procesal: agosto"
        if day.weekday() >= 5:
            return "Fin de semana"
        return None

    def next_business_day(self, day: date) -> date:
        day += timedelta(days=1)
        while self.reason_not_business(day):
            day += timedelta(days=1)
        return day


@dataclass
class DeadlineResult:
    due_on: date
    grace_until: date
    skipped: list[tuple[date, str]] = field(default_factory=list)
    rules_applied: list[str] = field(default_factory=list)


def _add_months(start: date, months: int) -> date:
    month_index = start.month - 1 + months
    year, month = start.year + month_index // 12, month_index % 12 + 1
    return date(year, month, min(start.day, calendar.monthrange(year, month)[1]))


def calculate_deadline(
    notified_on: date,
    amount: int,
    unit: Unit,
    region: Region | None = None,
    extra_holidays: list[date] | None = None,
    august_business: bool = False,
) -> DeadlineResult:
    if amount <= 0:
        raise ValueError("amount must be positive")
    cal = Calendar(region, frozenset(extra_holidays or []), august_business)
    rules = ["Inhábiles: sábados, domingos, festivos nacionales, 24 y 31 de diciembre (art. 130 LEC)"]
    rules.append(
        "Agosto tratado como hábil (asunto urgente)" if august_business else "Agosto inhábil (art. 130.2 LEC)"
    )
    if region == "andalucia":
        rules.append("Festivos de Andalucía: 28 de febrero y Jueves Santo")
    if extra_holidays:
        rules.append("Festivos locales indicados por el usuario")

    skipped: list[tuple[date, str]] = []
    if unit == "business_days":
        rules.insert(0, "Plazo por días hábiles: se cuenta desde el día siguiente a la notificación (art. 133.1 LEC)")
        day, counted = notified_on, 0
        while counted < amount:
            day += timedelta(days=1)
            reason = cal.reason_not_business(day)
            if reason:
                skipped.append((day, reason))
            else:
                counted += 1
        due = day
    else:
        months = amount if unit == "months" else amount * 12
        rules.insert(0, "Plazo por meses o años: de fecha a fecha (art. 133.3 LEC)")
        due = _add_months(notified_on, months)
        reason = cal.reason_not_business(due)
        if reason:
            skipped.append((due, reason))
            due = cal.next_business_day(due)
            rules.append("Vence en día inhábil: se traslada al siguiente hábil (art. 133.4 LEC)")

    rules.append("Día de gracia: hasta las 15:00 del siguiente día hábil (art. 135.1 LEC)")
    return DeadlineResult(due_on=due, grace_until=cal.next_business_day(due), skipped=skipped, rules_applied=rules)
