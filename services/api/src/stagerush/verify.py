"""Check the promises against the database itself, after a rush. Exits 1 if any is broken."""

import sys

from sqlalchemy import create_engine, text

from stagerush.config import Settings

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
    "fans with more than 4 tickets for a show with a line": (
        "SELECT count(*) FROM (SELECT h.line_place FROM tickets t "
        "JOIN orders o ON o.id = t.order_id JOIN holds h ON h.id = o.hold_id "
        "WHERE h.line_place IS NOT NULL GROUP BY h.line_place HAVING count(*) > 4) x"
    ),
    "seats sold without a turn in line": (
        "SELECT count(*) FROM tickets t JOIN orders o ON o.id = t.order_id "
        "JOIN holds h ON h.id = o.hold_id JOIN seats s ON s.id = t.seat_id "
        "JOIN events e ON e.id = s.event_id WHERE e.room IS NOT NULL AND h.line_place IS NULL"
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
