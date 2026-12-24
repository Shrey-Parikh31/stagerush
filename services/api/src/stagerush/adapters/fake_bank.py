from uuid import UUID

from sqlalchemy import Engine, text

from stagerush.application.ports import BankSilent
from stagerush.domain.pricing import Money


class FakeBank:
    """A pretend bank with its own table, so it remembers charges across restarts."""

    def __init__(self, engine: Engine) -> None:
        self._engine = engine

    def charge(self, key: UUID, amount: Money, card: str) -> bool:
        with self._engine.begin() as c:
            first_time = c.execute(
                text(
                    "INSERT INTO bank_charges (key, amount_cents, approved) "
                    "VALUES (:key, :amount, :ok) ON CONFLICT (key) DO NOTHING"
                ),
                {"key": key, "amount": amount.cents, "ok": card != "declined"},
            ).rowcount
            approved = c.execute(
                text("SELECT approved FROM bank_charges WHERE key = :key AND amount_cents = :a"),
                {"key": key, "a": amount.cents},
            ).scalar_one()
        if first_time and card == "lost-reply":
            raise BankSilent
        return bool(approved)
