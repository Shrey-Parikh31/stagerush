"""How slow is one "where am I in line?" as the line gets longer? Prints a table.

Fills a spare database with pretend people, so it refuses to run on the shop's own database.
Run: cd services/api && STAGERUSH_DATABASE_URL=.../stagerush_load uv run python ../../load/long_line.py
"""

import statistics
import time

from sqlalchemy import create_engine, text
from stagerush.adapters.postgres import PostgresStore
from stagerush.config import Settings

SHOW = "paper-comets"
engine = create_engine(Settings().database_url.get_secret_value())
assert engine.url.database == "stagerush_load", "only for the spare database"
store = PostgresStore(engine)


def run(sql, **values):
    with engine.begin() as c:
        return c.execute(text(sql), values)


def fill(people):
    run("TRUNCATE line_places")
    run("DELETE FROM fans")
    run(
        "INSERT INTO fans (phone) SELECT 'pretend-' || n FROM generate_series(1, :n) n",
        n=people,
    )
    run(
        "INSERT INTO line_places (event_id, fan_id, place) SELECT :show, id, random() FROM fans",
        show=SHOW,
    )
    run("UPDATE events SET on_sale_at = now() WHERE id = :show", show=SHOW)
    with engine.connect().execution_options(isolation_level="AUTOCOMMIT") as c:
        c.execute(text("VACUUM ANALYZE fans, line_places"))


def ask(state):
    """Milliseconds for one check by the last person in line, the middle of up to 15 tries."""
    with engine.connect() as c:
        last = c.execute(
            text(
                "SELECT fan_id FROM line_places WHERE event_id = :s ORDER BY place DESC LIMIT 1"
            ),
            {"s": SHOW},
        ).scalar_one()
    took, stop = [], time.perf_counter() + 5
    while len(took) < 15 and (len(took) < 3 or time.perf_counter() < stop):
        run("UPDATE line_places SET turn_until = NULL WHERE fan_id = :fan", fan=last)
        start = time.perf_counter()
        status = store.check_line(SHOW, last)
        took.append((time.perf_counter() - start) * 1000)
        assert status.state == state, status
    return statistics.median(took)


print(
    f"{'people in line':>14} {'one check, ms':>14} {'when all in front left, ms':>27}"
)
for people in (1_000, 10_000, 100_000, 1_000_000):
    fill(people)
    normal = ask("waiting")
    # The worst line: everyone in front has closed the page, so the check looks past them all
    # and lets the last person in.
    run("UPDATE line_places SET turn_until = NULL, seen_at = now() - interval '1 hour'")
    print(f"{people:>14,} {normal:>14.1f} {ask('in'):>27.1f}", flush=True)
