from dataclasses import dataclass
from enum import StrEnum
from uuid import UUID

from stagerush.domain.pricing import Money


class OrderStatus(StrEnum):
    PENDING = "pending"
    PAID = "paid"
    FAILED = "failed"


class IllegalMove(Exception):
    pass


def move(current: OrderStatus, new: OrderStatus) -> OrderStatus:
    if current is not OrderStatus.PENDING or new is OrderStatus.PENDING:
        raise IllegalMove(f"{current} to {new}")
    return new


@dataclass(frozen=True)
class Seat:
    id: int
    area: str
    row: str
    number: int
    access: str
    price: Money


@dataclass(frozen=True)
class Hold:
    id: UUID
    seconds: int
    seats: list[Seat]


@dataclass(frozen=True)
class Ticket:
    code: str
    seat: Seat


@dataclass(frozen=True)
class Order:
    id: UUID
    status: OrderStatus
    card: str
    total: Money
    tickets: list[Ticket]
