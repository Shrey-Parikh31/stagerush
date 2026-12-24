import logging
import secrets
from hashlib import sha256
from uuid import UUID

from stagerush.application.ports import Bank, BankSilent, Store
from stagerush.domain.orders import Hold, Order, OrderStatus
from stagerush.domain.pricing import Money, Quote, quote

HOLD_SECONDS = 120
log = logging.getLogger("stagerush")


class Checkout:
    def __init__(self, store: Store, bank: Bank) -> None:
        self._store = store
        self._bank = bank

    def join_line(self, event_id: str, fan_id: UUID) -> None:
        self._store.join_line(event_id, fan_id, secrets.SystemRandom().random())

    def hold(self, event_id: str, seat_ids: list[int], fan_id: UUID) -> Hold:
        return self._store.claim(event_id, seat_ids, fan_id, HOLD_SECONDS)

    def quote(self, hold_id: UUID, fan_id: UUID, code: str | None, gold: bool) -> Quote:
        return quote(self._store.held_total(hold_id, fan_id), code, gold)

    def pay(
        self, hold_id: UUID, fan_id: UUID, key: str, card: str, code: str | None, gold: bool
    ) -> Order:
        def price(subtotal: Money) -> Quote:
            return quote(subtotal, code, gold)

        fingerprint = sha256(f"{card}|{code}|{gold}".encode()).hexdigest()
        order = self._store.begin_payment(hold_id, fan_id, key, fingerprint, card, price)
        return self._settle(order)

    def recover(self, older_than_seconds: int = 10) -> None:
        """Ask the bank again about payments whose answer never arrived."""
        for order in self._store.stuck_orders(older_than_seconds):
            try:
                self._settle(order)
            except Exception:  # one broken payment must not stop the others
                log.exception("could not recover order %s", order.id)

    def _settle(self, order: Order) -> Order:
        if order.status is not OrderStatus.PENDING:
            return order
        try:
            approved = self._bank.charge(order.id, order.total, order.card)
        except BankSilent:
            log.warning("bank did not answer for order %s", order.id)
            return order
        return self._store.finish_payment(order.id, approved)
