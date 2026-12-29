"""Procedural facts decided by code, never by the model.

After an opposition in a monitorio (art. 818.2 LEC) the claim continues through the trial that
matches its amount: juicio verbal up to 15.000 € (art. 250.2 LEC) and juicio ordinario above.
"""

import re
from decimal import Decimal, InvalidOperation

VERBAL_LIMIT = Decimal("15000")

# 48.300 € · 15.000,01 € · 1.250,50 euros · 900€
AMOUNT = re.compile(r"(?<![\d.,])(\d{1,3}(?:\.\d{3})+|\d+)(?:,(\d{1,2}))?\s*(?:€|euros?\b)", re.IGNORECASE)


def claimed_amount(text: str) -> Decimal | None:
    """The largest euro amount written in the text (the total claim), or None."""
    amounts = []
    for whole, cents in AMOUNT.findall(text or ""):
        try:
            amounts.append(Decimal(whole.replace(".", "") + (f".{cents}" if cents else "")))
        except InvalidOperation:
            continue
    return max(amounts) if amounts else None


def trial_after_opposition(amount: Decimal | None) -> str | None:
    if amount is None:
        return None
    return "juicio verbal" if amount <= VERBAL_LIMIT else "juicio ordinario"


def format_euros(amount: Decimal) -> str:
    whole, _, cents = f"{amount:.2f}".partition(".")
    grouped = f"{int(whole):,}".replace(",", ".")
    return f"{grouped},{cents} €" if cents != "00" else f"{grouped} €"
