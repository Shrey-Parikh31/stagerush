import secrets
from collections.abc import Callable
from typing import Any
from uuid import UUID, uuid4

from sqlalchemy import Connection, Engine, Row, text

from stagerush.application.ports import (
    HoldExpired,
    KeyReused,
    NotFound,
    NotYourTurn,
    SeatsTaken,
    ShowStarted,
    TicketLimit,
)
from stagerush.domain.line import (
    AWAY_SECONDS,
    TURN_SECONDS,
    LineStatus,
    ask_before_opening,
    ask_while_waiting,
)
from stagerush.domain.orders import (
    TICKETS_PER_FAN,
    TICKETS_PER_FAN_WITH_LINE,
    Hold,
    Order,
    OrderStatus,
    Seat,
    Ticket,
    move,
)
from stagerush.domain.pricing import Money, Quote

FREE = "(status = 'free' OR (status = 'held' AND held_until <= clock_timestamp()))"
STARTED = "starts_at <= clock_timestamp() AS started"
MINE = "hold_id = :hold AND status = 'held'"
BOUGHT = (
    "SELECT count(*) FROM seats s JOIN holds h ON h.id = s.hold_id WHERE h.fan_id = :fan "
    "AND s.event_id = :event AND s.status IN ('paying', 'sold')"
)


def _seat(r: Row[Any]) -> Seat:
    return Seat(r.id, r.area, r.row_name, r.number, r.access, Money(r.price_cents))


def _order(c: Connection, r: Row[Any]) -> Order:
    seats = c.execute(
        text(
            "SELECT s.*, t.code FROM seats s LEFT JOIN tickets t ON t.seat_id = s.id "
            "WHERE s.hold_id = :hold ORDER BY s.id"
        ),
        {"hold": r.hold_id},
    ).all()
    return Order(
        r.id,
        OrderStatus(r.status),
        r.card,
        Money(r.total_cents),
        seats[0].event_id if seats else "",  # a declined order can lose its seats later
        r.created_at,
        [_seat(s) for s in seats],
        [Ticket(s.code, _seat(s)) for s in seats if s.code],
    )


def _lock_hold(c: Connection, hold_id: UUID, fan_id: UUID) -> None:
    found = c.execute(
        text("SELECT 1 FROM holds WHERE id = :hold AND fan_id = :fan FOR UPDATE"),
        {"hold": hold_id, "fan": fan_id},
    ).first()
    if found is None:
        raise NotFound


def _lock_seats(c: Connection, hold_id: UUID) -> None:
    """In id order, like every other seat lock, so no two fans can block each other forever."""
    c.execute(
        text("SELECT 1 FROM seats WHERE hold_id = :hold ORDER BY id FOR UPDATE"), {"hold": hold_id}
    )


def _limit(room: int | None) -> int:
    return TICKETS_PER_FAN if room is None else TICKETS_PER_FAN_WITH_LINE


def _lock_fan(c: Connection, fan_id: UUID) -> None:
    """Makes one fan's tabs and devices take turns, so no ticket limit can be raced."""
    c.execute(text("SELECT 1 FROM fans WHERE id = :fan FOR NO KEY UPDATE"), {"fan": fan_id})


class PostgresStore:
    def __init__(self, engine: Engine) -> None:
        self._engine = engine

    def events(self) -> list[dict[str, Any]]:
        with self._engine.connect() as c:
            rows = c.execute(
                text(
                    "SELECT e.id, e.kind, e.title, e.venue, e.city, e.details, e.about, "
                    "e.starts_at, e.timezone, e.room IS NOT NULL AS has_line, "
                    "ceil(extract(epoch FROM e.on_sale_at - clock_timestamp()))::int AS opens_in, "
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
                    "SELECT id, area, row_name AS row, number, access, price_cents, "
                    f"CASE WHEN {FREE} THEN 'free' WHEN status = 'sold' THEN 'taken' "
                    "ELSE 'held' END AS status FROM seats WHERE event_id = :event ORDER BY id"
                ),
                {"event": event_id},
            )
            return [dict(r._mapping) for r in rows]

    def join_line(self, event_id: str, fan_id: UUID, lot: float) -> None:
        """Before the sale opens a place is drawn at random (0 to 1). After, it is the arrival time.

        Arrival times are far bigger than 1, so everyone in the draw goes before latecomers.
        Joining twice changes nothing. Joining after a turn has ended goes to the back.
        """
        with self._engine.begin() as c:
            event = self._line_event(c, event_id)
            bought = c.execute(text(BOUGHT), {"fan": fan_id, "event": event_id}).scalar_one()
            if bought >= _limit(event.room):
                raise TicketLimit(_limit(event.room))
            c.execute(
                text(
                    "INSERT INTO line_places AS mine (event_id, fan_id, place) SELECT id, :fan, "
                    "CASE WHEN clock_timestamp() < on_sale_at THEN :lot "
                    "ELSE extract(epoch FROM clock_timestamp()) END FROM events WHERE id = :event "
                    "ON CONFLICT (event_id, fan_id) DO UPDATE SET place = excluded.place, "
                    "turn_until = NULL, seen_at = clock_timestamp() "
                    "WHERE mine.turn_until <= clock_timestamp()"
                ),
                {"event": event_id, "fan": fan_id, "lot": lot},
            )

    def _line_event(self, c: Connection, event_id: str) -> Row[Any]:
        event = c.execute(
            text(f"SELECT room, {STARTED} FROM events WHERE id = :event AND room IS NOT NULL"),
            {"event": event_id},
        ).first()
        if event is None:
            raise NotFound
        if event.started:
            raise ShowStarted
        return event

    def check_line(self, event_id: str, fan_id: UUID) -> LineStatus:
        me = {"event": event_id, "fan": fan_id}
        # Saved on its own first, so two fans checking in can never wait on each other's row.
        with self._engine.begin() as c:
            seen = c.execute(
                text(
                    "UPDATE line_places SET seen_at = clock_timestamp() "
                    "WHERE event_id = :event AND fan_id = :fan"
                ),
                me,
            ).rowcount
        if not seen:
            raise NotFound
        with self._engine.begin() as c:
            self._let_fans_in(c, event_id)
        # shortcut: counts the fans ahead on every check, keep a running count past ~100,000 fans
        # (measured in docs/metrics.md).
        with self._engine.connect() as c:
            r = c.execute(
                text(
                    "SELECT e.room,"
                    " ceil(extract(epoch FROM e.on_sale_at - clock_timestamp()))::int AS opens,"
                    " ceil(extract(epoch FROM p.turn_until - clock_timestamp()))::int AS turn,"
                    " (SELECT count(*) FROM line_places a WHERE a.event_id = p.event_id"
                    "  AND a.turn_until IS NULL AND a.place < p.place) AS ahead,"
                    f" (SELECT count(*) FROM seats WHERE event_id = p.event_id AND {FREE}) AS free,"
                    " EXISTS (SELECT 1 FROM seats WHERE event_id = p.event_id"
                    "  AND status <> 'sold') AS any_left,"
                    f" ({BOUGHT}) AS bought"
                    " FROM line_places p JOIN events e ON e.id = p.event_id"
                    " WHERE p.event_id = :event AND p.fan_id = :fan"
                ),
                me,
            ).one()
        can_buy = _limit(r.room) - r.bought
        if r.turn is not None and r.turn > 0:
            return LineStatus("in", seconds=r.turn, can_buy=can_buy)
        if not r.any_left:
            return LineStatus("sold_out", can_buy=can_buy)
        if r.turn is not None:
            return LineStatus("over", can_buy=can_buy)
        if r.opens > 0:
            ask_in = ask_before_opening(r.opens, secrets.SystemRandom().random())
            return LineStatus("soon", seconds=r.opens, can_buy=can_buy, ask_in=ask_in)
        return LineStatus(
            "waiting",
            ahead=r.ahead,
            seats_left=r.free,
            can_buy=can_buy,
            ask_in=ask_while_waiting(r.ahead, r.room),
        )

    def doing(self, fan_id: UUID) -> dict[str, Any]:
        """What the fan has going on now, so any page or device can show it."""
        with self._engine.connect() as c:
            holds = c.execute(
                text(
                    "SELECT h.id, s.event_id, array_agg(s.id ORDER BY s.id) AS seat_ids, "
                    "ceil(extract(epoch FROM min(s.held_until) - clock_timestamp()))::int "
                    "AS seconds FROM holds h JOIN seats s ON s.hold_id = h.id "
                    "WHERE h.fan_id = :fan AND s.status = 'held' "
                    "AND s.held_until > clock_timestamp() GROUP BY h.id, s.event_id"
                ),
                {"fan": fan_id},
            ).all()
            lines = c.execute(
                text(
                    "SELECT event_id FROM line_places p WHERE fan_id = :fan "
                    "AND (turn_until IS NULL OR turn_until > clock_timestamp()) "
                    "AND EXISTS (SELECT 1 FROM seats s WHERE s.event_id = p.event_id "
                    "AND s.status <> 'sold')"
                ),
                {"fan": fan_id},
            ).scalars()
            return {"holds": [dict(h._mapping) for h in holds], "lines": list(lines)}

    def _let_fans_in(self, c: Connection, event_id: str) -> None:
        # One request at a time does this. The others skip it, so nobody queues for the lock.
        event = c.execute(
            text(
                "SELECT room FROM events WHERE id = :event AND on_sale_at <= clock_timestamp() "
                "FOR NO KEY UPDATE SKIP LOCKED"
            ),
            {"event": event_id},
        ).first()
        if event is None:
            return
        c.execute(
            text(
                "UPDATE line_places"
                " SET turn_until = clock_timestamp() + make_interval(secs => :turn)"
                " WHERE event_id = :event AND fan_id IN (SELECT fan_id FROM line_places"
                "  WHERE event_id = :event AND turn_until IS NULL"
                "  AND seen_at > clock_timestamp() - make_interval(secs => :away)"
                "  ORDER BY place, fan_id LIMIT greatest(0,"
                f"   least(:room, (SELECT count(*) FROM seats WHERE event_id = :event AND {FREE}))"
                "   - (SELECT count(*) FROM line_places"
                "      WHERE event_id = :event AND turn_until > clock_timestamp())))"
            ),
            {"event": event_id, "room": event.room, "turn": TURN_SECONDS, "away": AWAY_SECONDS},
        )

    def claim(self, event_id: str, seat_ids: list[int], fan_id: UUID, seconds: int) -> Hold:
        """Hold these seats instead of any others this fan is holding for the show."""
        me = {"event": event_id, "fan": fan_id}
        with self._engine.begin() as c:
            _lock_fan(c, fan_id)
            event = c.execute(
                text(f"SELECT room, {STARTED} FROM events WHERE id = :event"), me
            ).first()
            if event is None:
                raise NotFound
            if event.started:
                raise ShowStarted
            room = event.room
            if (
                room is not None
                and not c.execute(
                    text(
                        "SELECT turn_until > clock_timestamp() FROM line_places "
                        "WHERE event_id = :event AND fan_id = :fan"
                    ),
                    me,
                ).scalar()
            ):
                raise NotYourTurn
            if c.execute(text(BOUGHT), me).scalar_one() + len(seat_ids) > _limit(room):
                raise TicketLimit(_limit(room))
            # Locking in id order means two overlapping groups can never block each other forever.
            mine = "(status = 'held' AND hold_id IN (SELECT id FROM holds WHERE fan_id = :fan))"
            rows = c.execute(
                text(
                    f"SELECT *, {FREE} OR {mine} AS free FROM seats WHERE event_id = :event "
                    f"AND (id = ANY(:ids) OR {mine}) ORDER BY id FOR UPDATE"
                ),
                {**me, "ids": seat_ids},
            ).all()
            wanted = [r for r in rows if r.id in seat_ids]
            if len(wanted) == len(seat_ids) and all(r.free for r in wanted):
                c.execute(
                    text(
                        "UPDATE seats SET status = 'free', hold_id = NULL, held_until = NULL "
                        "WHERE id = ANY(:ids) AND status = 'held'"
                    ),
                    {"ids": [r.id for r in rows]},
                )
                hold_id = uuid4()
                c.execute(
                    text("INSERT INTO holds (id, fan_id) VALUES (:id, :fan)"),
                    {"id": hold_id, "fan": fan_id},
                )
                c.execute(
                    text(
                        "UPDATE seats SET status = 'held', hold_id = :hold, "
                        "held_until = (SELECT clock_timestamp() + make_interval(secs => :secs)) "
                        "WHERE id = ANY(:ids)"
                    ),
                    {"hold": hold_id, "secs": seconds, "ids": seat_ids},
                )
                return Hold(hold_id, event_id, seconds, [_seat(r) for r in wanted])
        taken = next((r for r in wanted if not r.free), None)
        raise SeatsTaken(self._nearby(event_id, taken) if taken else [])

    def hold(self, hold_id: UUID, fan_id: UUID) -> Hold:
        with self._engine.begin() as c:
            _lock_hold(c, hold_id, fan_id)  # so a payment cannot start between the two reads
            live = c.execute(
                text(
                    "SELECT * FROM orders WHERE hold_id = :hold AND status IN ('pending', 'paid')"
                ),
                {"hold": hold_id},
            ).first()
            if live is not None:
                order = _order(c, live)
                return Hold(hold_id, order.event_id, 0, order.seats, order)
            seats = c.execute(
                text(
                    "SELECT *, ceil(extract(epoch FROM held_until - clock_timestamp()))::int AS "
                    f"seconds FROM seats WHERE {MINE} AND held_until > clock_timestamp() "
                    "ORDER BY id"
                ),
                {"hold": hold_id},
            ).all()
        if not seats:
            raise HoldExpired
        return Hold(hold_id, seats[0].event_id, seats[0].seconds, [_seat(s) for s in seats])

    def _nearby(self, event_id: str, seat: Row[Any]) -> list[Seat]:
        with self._engine.connect() as c:
            rows = c.execute(
                text(
                    f"SELECT * FROM seats WHERE {FREE} AND event_id = :event AND access = :access "
                    "ORDER BY area <> :area, row_name <> :row, abs(number - :number), id LIMIT 2"
                ),
                {
                    "event": event_id,
                    "area": seat.area,
                    "row": seat.row_name,
                    "number": seat.number,
                    "access": seat.access,
                },
            )
            return [_seat(r) for r in rows]

    def held_total(self, hold_id: UUID, fan_id: UUID) -> Money:
        with self._engine.begin() as c:
            _lock_hold(c, hold_id, fan_id)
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

    def release(self, hold_id: UUID, fan_id: UUID) -> None:
        with self._engine.begin() as c:
            _lock_hold(c, hold_id, fan_id)
            _lock_seats(c, hold_id)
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
        fan_id: UUID,
        key: str,
        fingerprint: str,
        card: str,
        price: Callable[[Money], Quote],
    ) -> Order:
        with self._engine.begin() as c:
            _lock_fan(c, fan_id)
            _lock_hold(c, hold_id, fan_id)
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
            if approved:  # their turn is done, so the next fan can come in
                c.execute(
                    text(
                        "UPDATE line_places SET turn_until = clock_timestamp() "
                        "WHERE turn_until > clock_timestamp() "
                        "AND fan_id = (SELECT fan_id FROM holds WHERE id = :hold) "
                        "AND event_id = (SELECT event_id FROM seats WHERE hold_id = :hold LIMIT 1)"
                    ),
                    {"hold": row.hold_id},
                )
            _lock_seats(c, row.hold_id)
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

    def order(self, order_id: UUID, fan_id: UUID) -> Order:
        with self._engine.connect() as c:
            row = c.execute(
                text(
                    "SELECT o.* FROM orders o JOIN holds h ON h.id = o.hold_id "
                    "WHERE o.id = :id AND h.fan_id = :fan"
                ),
                {"id": order_id, "fan": fan_id},
            ).first()
            if row is None:
                raise NotFound
            return _order(c, row)

    def orders(self, fan_id: UUID) -> list[Order]:
        with self._engine.connect() as c:
            rows = c.execute(
                text(
                    "SELECT o.* FROM orders o JOIN holds h ON h.id = o.hold_id "
                    "WHERE h.fan_id = :fan AND o.status IN ('pending', 'paid') "
                    "ORDER BY o.created_at DESC"
                ),
                {"fan": fan_id},
            ).all()
            return [_order(c, r) for r in rows]

    def stuck_orders(self, older_than_seconds: int) -> list[Order]:
        with self._engine.connect() as c:
            rows = c.execute(
                text(
                    "SELECT * FROM orders WHERE status = 'pending' "
                    "AND created_at <= clock_timestamp() - make_interval(secs => :age) "
                    "ORDER BY random() LIMIT 100"  # so 100 hopeless ones cannot block the rest
                ),
                {"age": older_than_seconds},
            ).all()
            return [_order(c, r) for r in rows]
