"""Claim amount and the trial that follows a monitorio opposition are decided by code."""

from decimal import Decimal

import pytest

from app.services.procedure import claimed_amount, format_euros, trial_after_opposition


@pytest.mark.parametrize(
    ("text", "amount"),
    [
        ("Facturas pendientes por 48.300 € de la obra", Decimal("48300")),
        ("deuda de 15.000 €", Decimal("15000")),
        ("deuda de 15.000,01 €", Decimal("15000.01")),
        ("reclama 1.250,50 euros más intereses", Decimal("1250.50")),
        ("importe: 900€", Decimal("900")),
        ("tres facturas de 18.200,00 €, 16.900,00 € y 13.200,00 €; total 48.300,00 €", Decimal("48300.00")),
        ("sin importes, expediente 2026/0003 y art. 818 LEC", None),
    ],
    ids=["miles", "umbral", "umbral-mas-un-centimo", "euros-palabra", "sin-espacio", "toma-el-mayor", "sin-cuantia"],
)
def test_claimed_amount(text, amount):
    assert claimed_amount(text) == amount


@pytest.mark.parametrize(
    ("amount", "trial"),
    [(Decimal("15000"), "juicio verbal"), (Decimal("15000.01"), "juicio ordinario"),
     (Decimal("48300"), "juicio ordinario"), (Decimal("900"), "juicio verbal"), (None, None)],
)
def test_trial_after_opposition_threshold(amount, trial):
    assert trial_after_opposition(amount) == trial


def test_format_euros():
    assert format_euros(Decimal("48300")) == "48.300 €"
    assert format_euros(Decimal("15000.01")) == "15.000,01 €"
