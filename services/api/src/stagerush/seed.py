"""Pretend shows. Deletes everything first, so it only runs on this machine and with --reset."""

import sys

from sqlalchemy import create_engine, text
from sqlalchemy.engine import make_url

from stagerush.config import Settings

SHOWS = {
    ("paper-comets", "concert", "Paper Comets live", "Harbor Hall", 7): [
        ("floor", 60, 12000),
        ("left", 36, 8500),
        ("right", 36, 8500),
        ("balcony", 48, 5500),
    ],
    ("moon-heist", "movie", "The Moon Heist", "Lantern Cinema, screen 2", 2): [
        ("front", 24, 900),
        ("middle", 30, 1400),
        ("back", 30, 1200),
    ],
}


def main() -> None:
    url = Settings().database_url.get_secret_value()
    if "--reset" not in sys.argv or make_url(url).host not in ("127.0.0.1", "localhost"):
        sys.exit("This deletes every order. Run it with --reset, on a local database only.")
    with create_engine(url).begin() as c:
        c.execute(text("TRUNCATE events, holds, bank_charges RESTART IDENTITY CASCADE"))
        for (slug, kind, title, venue, days), areas in SHOWS.items():
            c.execute(
                text(
                    "INSERT INTO events (id, kind, title, venue, starts_at) VALUES "
                    "(:id, :kind, :title, :venue, "
                    "(date_trunc('day', now() AT TIME ZONE 'America/New_York') "
                    "+ make_interval(days => :days, hours => 19)) AT TIME ZONE 'America/New_York')"
                ),
                {"id": slug, "kind": kind, "title": title, "venue": venue, "days": days},
            )
            for area, count, cents in areas:
                c.execute(
                    text(
                        "INSERT INTO seats (event_id, area, number, price_cents) "
                        "SELECT :event, :area, n, :cents FROM generate_series(1, :count) n"
                    ),
                    {"event": slug, "area": area, "cents": cents, "count": count},
                )
    print("Two shows are on sale.")


if __name__ == "__main__":
    main()
