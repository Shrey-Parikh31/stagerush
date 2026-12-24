from collections.abc import Callable
from typing import Protocol
from uuid import UUID

from stagerush.domain.line import LineStatus
from stagerush.domain.orders import Hold, Order, Seat
from stagerush.domain.pricing import Money, Quote


class SeatsTaken(Exception):
    def __init__(self, nearby: list[Seat]) -> None:
        self.nearby = nearby


class NotFound(Exception):
    """Also raised for a wrong token, so a stranger cannot tell which holds exist."""


class HoldExpired(Exception):
    pass


class NotYourTurn(Exception):
    pass


class TicketLimit(Exception):
    pass


class KeyReused(Exception):
    pass


class BankSilent(Exception):
    """No answer. The money may or may not have moved, so this is never treated as a decline."""


class Bank(Protocol):
    def charge(self, key: UUID, amount: Money, card: str) -> bool:
        """True if approved. Asking again with the same key never charges twice."""


class Store(Protocol):
    def join_line(self, event_id: str, token_hash: str, lot: float) -> None: ...
    def check_line(self, token_hash: str) -> LineStatus: ...
    def claim(
        self,
        event_id: str,
        seat_ids: list[int],
        token_hash: str,
        seconds: int,
        line_place: str | None = None,
    ) -> Hold: ...
    def held_total(self, hold_id: UUID, token_hash: str) -> Money: ...
    def release(self, hold_id: UUID, token_hash: str) -> None: ...
    def begin_payment(
        self,
        hold_id: UUID,
        token_hash: str,
        key: str,
        fingerprint: str,
        card: str,
        price: Callable[[Money], Quote],
    ) -> Order: ...
    def finish_payment(self, order_id: UUID, approved: bool) -> Order: ...
    def order(self, order_id: UUID, token_hash: str) -> Order: ...
    def stuck_orders(self, older_than_seconds: int) -> list[Order]: ...
