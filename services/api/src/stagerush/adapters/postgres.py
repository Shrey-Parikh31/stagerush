import secrets
from collections.abc import Callable
from typing import Any
from uuid import UUID, uuid4

from sqlalchemy import Connection, Engine, Row, text

from stagerush.application.ports import HoldExpired, KeyReused, NotFound, SeatsTaken
from stagerush.domain.orders import Hold, Order, OrderStatus, Seat, Ticket, move
from stagerush.domain.pricing import Money, Quote

FREE = "(status = 'free' OR (status = 'held' AND held_until <= clock_timestamp()))"
MINE = "hold_id = :hold AND status = 'held'"


def _seat(r: Row[Any]) -> Seat:
    return Seat(r.id, r.area, r.number, Money(r.price_cents))


def _order(c: Connection, r: Row[Any]) -> Order:
    tickets = c.execute(
        text(
            "SELECT t.code, s.id, s.area, s.number, s.price_cents FROM tickets t "
            "JOIN seats s ON s.id = t.seat_id WHERE t.order_id = :id ORDER BY s.id"
        ),
        {"id": r.id},
    )
    return Order(
        r.id,
        OrderStatus(r.status),
        r.card,
        Money(r.total_cents),
        [Ticket(t.code, _seat(t)) for t in tickets],
    )


def _lock_hold(c: Connection, hold_id: UUID, token_hash: str) -> None:
    found = c.execute(
        text("SELECT 1 FROM holds WHERE id = :hold AND token_hash = :token FOR UPDATE"),
        {"hold": hold_id, "token": token_hash},
    ).first()
    if found is None:
        raise NotFound


class PostgresStore:
    def __init__(self, engine: Engine) -> None:
        self._engine = engine

    def events(self) -> list[dict[str, Any]]:
        with self._engine.connect() as c:
            rows = c.execute(
                text(
                    "SELECT e.id, e.kind, e.title, e.venue, e.starts_at, "
                    f"count(*) FILTER (WHERE {FREE}) AS seats_left, "
                    "min(s.price_cents) AS from_cents "
                    "FROM events e JOIN seats s ON s.event_id = e.id GROUP BY e.id "
                    "ORDER BY e.starts_at"
                )
            )
            return [dict(r._mapping) for r in rows]

    def seats(self, event_id: str) -> list[dict[str, Any]]:
        with self._engine.connect() as c:
            rows = c.execute(
                text(
                    "SELECT id, area, number, price_cents, "
                    f"CASE WHEN {FREE} THEN 'free' WHEN status = 'sold' THEN 'taken' "
                    "ELSE 'held' END AS status FROM seats WHERE event_id = :event ORDER BY id"
                ),
                {"event": event_id},
            )
            return [dict(r._mapping) for r in rows]

    def claim(self, event_id: str, seat_ids: list[int], token_hash: str, seconds: int) -> Hold:
        with self._engine.begin() as c:
            # Locking in id order means two overlapping groups can never block each other forever.
            rows = c.execute(
                text(
                    f"SELECT id, area, number, price_cents, {FREE} AS free FROM seats "
                    "WHERE event_id = :event AND id = ANY(:ids) ORDER BY id FOR UPDATE"
                ),
                {"event": event_id, "ids": seat_ids},
            ).all()
            if len(rows) == len(seat_ids) and all(r.free for r in rows):
                hold_id = uuid4()
                c.execute(
                    text("INSERT INTO holds (id, token_hash) VALUES (:id, :token)"),
                    {"id": hold_id, "token": token_hash},
                )
                c.execute(
                    text(
                        "UPDATE seats SET status = 'held', hold_id = :hold, "
                        "held_until = (SELECT clock_timestamp() + make_interval(secs => :secs)) "
                        "WHERE id = ANY(:ids)"
                    ),
                    {"hold": hold_id, "secs": seconds, "ids": seat_ids},
                )
                return Hold(hold_id, seconds, [_seat(r) for r in rows])
        taken = next((r for r in rows if not r.free), None)
        raise SeatsTaken(self._nearby(event_id, taken) if taken else [])

    def _nearby(self, event_id: str, seat: Row[Any]) -> list[Seat]:
        with self._engine.connect() as c:
            rows = c.execute(
                text(
                    f"SELECT id, area, number, price_cents FROM seats WHERE {FREE} "
                    "AND event_id = :event "
                    "ORDER BY area <> :area, abs(number - :number), id LIMIT 2"
                ),
                {"event": event_id, "area": seat.area, "number": seat.number},
            )
            return [_seat(r) for r in rows]

    def held_total(self, hold_id: UUID, token_hash: str) -> Money:
        with self._engine.begin() as c:
            _lock_hold(c, hold_id, token_hash)
            return self._total(c, hold_id)

    def _total(self, c: Connection, hold_id: UUID) -> Money:
        seats = c.execute(
            text(f"SELECT price_cents, held_until FROM seats WHERE {MINE} ORDER BY id FOR UPDATE"),
            {"hold": hold_id},
        ).all()
        # Read the clock once, after every seat is locked. From here on nobody else can take them.
        now = c.execute(text("SELECT clock_timestamp()")).scalar_one()
        if not seats or any(s.held_until <= now for s in seats):
            raise HoldExpired
        return Money(sum(s.price_cents for s in seats))

    def release(self, hold_id: UUID, token_hash: str) -> None:
        with self._engine.begin() as c:
            _lock_hold(c, hold_id, token_hash)
            c.execute(
                text(
                    "UPDATE seats SET status = 'free', hold_id = NULL, held_until = NULL "
                    "WHERE hold_id = :hold AND status = 'held'"
                ),
                {"hold": hold_id},
            )

    def begin_payment(
        self,
        hold_id: UUID,
        token_hash: str,
        key: str,
        fingerprint: str,
        card: str,
        price: Callable[[Money], Quote],
    ) -> Order:
        with self._engine.begin() as c:
            _lock_hold(c, hold_id, token_hash)
            # The same key repeats its own order. Another key joins a live one: one hold, one sale.
            old = c.execute(
                text(
                    "SELECT * FROM orders WHERE hold_id = :hold "
                    "AND (key = :key OR status IN ('pending', 'paid')) ORDER BY key = :key DESC"
                ),
                {"hold": hold_id, "key": key},
            ).first()
            if old is not None:
                if old.key == key and old.fingerprint != fingerprint:
                    raise KeyReused
                return _order(c, old)
            q = price(self._total(c, hold_id))
            c.execute(
                text(f"UPDATE seats SET status = 'paying' WHERE {MINE}"),
                {"hold": hold_id},
            )
            new = c.execute(
                text(
                    "INSERT INTO orders (id, hold_id, key, fingerprint, card, status, total_cents) "
                    "VALUES (:id, :hold, :key, :print, :card, 'pending', :total) RETURNING *"
                ),
                {
                    "id": uuid4(),
                    "hold": hold_id,
                    "key": key,
                    "print": fingerprint,
                    "card": card,
                    "total": q.total.cents,
                },
            ).one()
            return _order(c, new)

    def finish_payment(self, order_id: UUID, approved: bool) -> Order:
        with self._engine.begin() as c:
            row = c.execute(
                text("SELECT * FROM orders WHERE id = :id FOR UPDATE"), {"id": order_id}
            ).one()
            if row.status != OrderStatus.PENDING:
                return _order(c, row)  # another request finished it first
            status = move(
                OrderStatus(row.status), OrderStatus.PAID if approved else OrderStatus.FAILED
            )
            # After a decline the hold keeps its original deadline, so another card can be tried.
            seats = c.execute(
                text(
                    "UPDATE seats SET status = :status WHERE hold_id = :hold AND status = 'paying' "
                    "RETURNING id"
                ),
                {"status": "sold" if approved else "held", "hold": row.hold_id},
            ).scalars()
            if approved:
                c.execute(
                    text("INSERT INTO tickets (code, order_id, seat_id) VALUES (:code, :o, :s)"),
                    [
                        {"code": secrets.token_hex(5).upper(), "o": order_id, "s": seat}
                        for seat in seats
                    ],
                )
            done = c.execute(
                text("UPDATE orders SET status = :status WHERE id = :id RETURNING *"),
                {"status": status, "id": order_id},
            ).one()
            return _order(c, done)

    def order(self, order_id: UUID, token_hash: str) -> Order:
        with self._engine.connect() as c:
            row = c.execute(
                text(
                    "SELECT o.* FROM orders o JOIN holds h ON h.id = o.hold_id "
                    "WHERE o.id = :id AND h.token_hash = :token"
                ),
                {"id": order_id, "token": token_hash},
            ).first()
            if row is None:
                raise NotFound
            return _order(c, row)

    def stuck_orders(self, older_than_seconds: int) -> list[Order]:
        with self._engine.connect() as c:
            rows = c.execute(
                text(
                    "SELECT * FROM orders WHERE status = 'pending' "
                    "AND created_at <= clock_timestamp() - make_interval(secs => :age) "
                    "ORDER BY created_at LIMIT 100"
                ),
                {"age": older_than_seconds},
            ).all()
            return [_order(c, r) for r in rows]
