import logging
import secrets
from hashlib import sha256
from uuid import UUID

from stagerush.application.ports import Bank, BankSilent, Store
from stagerush.domain.orders import Hold, Order, OrderStatus
from stagerush.domain.pricing import Money, Quote, quote

HOLD_SECONDS = 120
log = logging.getLogger("stagerush")


def _hash(value: str) -> str:
    return sha256(value.encode()).hexdigest()


class Checkout:
    def __init__(self, store: Store, bank: Bank) -> None:
        self._store = store
        self._bank = bank

    def hold(self, event_id: str, seat_ids: list[int]) -> tuple[Hold, str]:
        token = secrets.token_urlsafe(32)
        return self._store.claim(event_id, seat_ids, _hash(token), HOLD_SECONDS), token

    def quote(self, hold_id: UUID, token: str, code: str | None, gold: bool) -> Quote:
        return quote(self._store.held_total(hold_id, _hash(token)), code, gold)

    def release(self, hold_id: UUID, token: str) -> None:
        self._store.release(hold_id, _hash(token))

    def pay(
        self, hold_id: UUID, token: str, key: str, card: str, code: str | None, gold: bool
    ) -> Order:
        def price(subtotal: Money) -> Quote:
            return quote(subtotal, code, gold)

        fingerprint = _hash(f"{card}|{code}|{gold}")
        order = self._store.begin_payment(hold_id, _hash(token), key, fingerprint, card, price)
        return self._settle(order)

    def order(self, order_id: UUID, token: str) -> Order:
        return self._store.order(order_id, _hash(token))

    def recover(self, older_than_seconds: int = 10) -> None:
        """Ask the bank again about payments whose answer never arrived."""
        for order in self._store.stuck_orders(older_than_seconds):
            self._settle(order)

    def _settle(self, order: Order) -> Order:
        if order.status is not OrderStatus.PENDING:
            return order
        try:
            approved = self._bank.charge(order.id, order.total, order.card)
        except BankSilent:
            log.warning("bank did not answer for order %s", order.id)
            return order
        return self._store.finish_payment(order.id, approved)
