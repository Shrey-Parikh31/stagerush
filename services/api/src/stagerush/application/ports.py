from collections.abc import Callable
from dataclasses import dataclass
from typing import Protocol
from uuid import UUID

from stagerush.domain.line import LineStatus
from stagerush.domain.orders import Hold, Order, Seat
from stagerush.domain.pricing import Money, Quote


class SeatsTaken(Exception):
    def __init__(self, nearby: list[Seat]) -> None:
        self.nearby = nearby


class NotFound(Exception):
    """Also raised for someone else's hold, so a stranger cannot tell which exist."""


class HoldExpired(Exception):
    pass


class ShowStarted(Exception):
    pass


class NotYourTurn(Exception):
    pass


class TicketLimit(Exception):
    def __init__(self, limit: int) -> None:
        self.limit = limit


class KeyReused(Exception):
    pass


class BankSilent(Exception):
    """No answer. The money may or may not have moved, so this is never treated as a decline."""


class NotSignedIn(Exception):
    pass


class WrongCode(Exception):
    pass


class CodeExpired(Exception):
    """Too old, already used, never sent, or guessed wrong too many times."""


class TooManyCodes(Exception):
    pass


@dataclass(frozen=True)
class Fan:
    id: UUID
    phone: str


class AccountStore(Protocol):
    def save_code(self, phone: str, code_hash: str, seconds: int) -> None: ...
    def sign_in(self, phone: str, code_hash: str, token_hash: str, seconds: int) -> None: ...
    def fan(self, token_hash: str) -> Fan: ...
    def sign_out(self, token_hash: str) -> None: ...


class Bank(Protocol):
    def charge(self, key: UUID, amount: Money, card: str) -> bool:
        """True if approved. Asking again with the same key never charges twice."""


class Store(Protocol):
    def join_line(self, event_id: str, fan_id: UUID, lot: float) -> None: ...
    def check_line(self, event_id: str, fan_id: UUID) -> LineStatus: ...
    def claim(self, event_id: str, seat_ids: list[int], fan_id: UUID, seconds: int) -> Hold: ...
    def hold(self, hold_id: UUID, fan_id: UUID) -> Hold: ...
    def held_total(self, hold_id: UUID, fan_id: UUID) -> Money: ...
    def release(self, hold_id: UUID, fan_id: UUID) -> None: ...
    def begin_payment(
        self,
        hold_id: UUID,
        fan_id: UUID,
        key: str,
        fingerprint: str,
        card: str,
        price: Callable[[Money], Quote],
    ) -> Order: ...
    def finish_payment(self, order_id: UUID, approved: bool) -> Order: ...
    def order(self, order_id: UUID, fan_id: UUID) -> Order: ...
    def orders(self, fan_id: UUID) -> list[Order]: ...
    def stuck_orders(self, older_than_seconds: int) -> list[Order]: ...
