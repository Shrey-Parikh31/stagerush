"""Check the promises against the database itself, after a rush. Exits 1 if any is broken."""

import sys

from sqlalchemy import create_engine, text

from stagerush.config import Settings
from stagerush.domain.orders import TICKETS_PER_FAN, TICKETS_PER_FAN_WITH_LINE

FACTS = {
    "tickets sold": "SELECT count(*) FROM tickets",
    "paid orders": "SELECT count(*) FROM orders WHERE status = 'paid'",
    "money taken by the bank, cents": (
        "SELECT coalesce(sum(amount_cents), 0) FROM bank_charges WHERE approved"
    ),
}
MUST_BE_ZERO = {
    "seats sold twice": (
        "SELECT count(*) FROM (SELECT seat_id FROM tickets GROUP BY seat_id HAVING count(*) > 1) x"
    ),
    "purchases charged twice": (
        "SELECT count(*) FROM (SELECT o.hold_id FROM orders o JOIN bank_charges b ON b.key = o.id "
        "WHERE b.approved GROUP BY o.hold_id HAVING count(*) > 1) x"
    ),
    "charged but no ticket": (
        "SELECT count(*) FROM bank_charges b WHERE approved "
        "AND NOT EXISTS (SELECT 1 FROM tickets t WHERE t.order_id = b.key)"
    ),
    "ticket but not charged the right amount": (
        "SELECT count(*) FROM orders o WHERE status = 'paid' AND NOT EXISTS (SELECT 1 FROM "
        "bank_charges b WHERE b.key = o.id AND b.approved AND b.amount_cents = o.total_cents)"
    ),
    "sold seats without a ticket": (
        "SELECT count(*) FROM seats s WHERE status = 'sold' "
        "AND NOT EXISTS (SELECT 1 FROM tickets t WHERE t.seat_id = s.id)"
    ),
    "people with more tickets for a show than allowed": (
        "SELECT count(*) FROM (SELECT 1 FROM tickets t "
        "JOIN orders o ON o.id = t.order_id JOIN holds h ON h.id = o.hold_id "
        "JOIN seats s ON s.id = t.seat_id JOIN events e ON e.id = s.event_id "
        "GROUP BY h.fan_id, e.id HAVING count(*) > "
        f"CASE WHEN e.room IS NULL THEN {TICKETS_PER_FAN} ELSE {TICKETS_PER_FAN_WITH_LINE} END) x"
    ),
    "seats sold to someone who was never in line": (
        "SELECT count(*) FROM tickets t JOIN orders o ON o.id = t.order_id "
        "JOIN holds h ON h.id = o.hold_id JOIN seats s ON s.id = t.seat_id "
        "JOIN events e ON e.id = s.event_id WHERE e.room IS NOT NULL AND NOT EXISTS (SELECT 1 "
        "FROM line_places l WHERE l.event_id = e.id AND l.fan_id = h.fan_id)"
    ),
    "payments still waiting": "SELECT count(*) FROM orders WHERE status = 'pending'",
}


def main() -> None:
    broken = 0
    with create_engine(Settings().database_url.get_secret_value()).connect() as c:
        for name, sql in FACTS.items():
            print(f"{name}: {c.execute(text(sql)).scalar_one()}")
        for name, sql in MUST_BE_ZERO.items():
            n = c.execute(text(sql)).scalar_one()
            broken += n
            print(f"{'ok  ' if n == 0 else 'FAIL'} {name}: {n}")
    sys.exit(1 if broken else 0)


if __name__ == "__main__":
    main()
