"""Pretend shows. Deletes everything first, so it only runs on this machine and with --reset."""

import argparse

from sqlalchemy import create_engine, text
from sqlalchemy.engine import make_url

from stagerush.config import Settings

# id, kind, title, venue, days from today, shoppers at a time (None means no waiting line)
# then for each area: name, rows, seats in a row, price in paise
SHOWS = {
    ("paper-comets", "concert", "Paper Comets live", "Harbor Hall, Mumbai", 7, 40): [
        ("floor", 6, 10, 450000),
        ("left", 4, 9, 300000),
        ("right", 4, 9, 300000),
        ("balcony", 4, 12, 180000),
    ],
    ("moon-heist", "movie", "The Moon Heist", "Lantern Cinema, Pune, screen 2", 2, None): [
        ("front", 2, 12, 18000),
        ("middle", 3, 10, 32000),
        ("back", 3, 10, 26000),
    ],
}


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--reset", action="store_true")
    parser.add_argument("--opens-in", type=int, default=60, help="seconds until the concert sale")
    args = parser.parse_args()
    url = Settings().database_url.get_secret_value()
    if not args.reset or make_url(url).host not in ("127.0.0.1", "localhost"):
        parser.error("this deletes every order: use --reset, on a local database only")
    with create_engine(url).begin() as c:
        c.execute(text("TRUNCATE events, holds, bank_charges RESTART IDENTITY CASCADE"))
        for (slug, kind, title, venue, days, room), areas in SHOWS.items():
            c.execute(
                text(
                    "INSERT INTO events (id, kind, title, venue, starts_at, room, on_sale_at) "
                    "VALUES (:id, :kind, :title, :venue, "
                    "(date_trunc('day', now() AT TIME ZONE 'Asia/Kolkata') "
                    "+ make_interval(days => :days, hours => 19)) AT TIME ZONE 'Asia/Kolkata', "
                    ":room, CASE WHEN CAST(:room AS int) IS NOT NULL "
                    "THEN clock_timestamp() + make_interval(secs => :opens) END)"
                ),
                {
                    "id": slug,
                    "kind": kind,
                    "title": title,
                    "venue": venue,
                    "days": days,
                    "room": room,
                    "opens": args.opens_in,
                },
            )
            for area, rows, across, price in areas:
                # Each area starts with a wheelchair space and the companion seat beside it.
                c.execute(
                    text(
                        "INSERT INTO seats (event_id, area, row_name, number, price_cents, access) "
                        "SELECT :event, :area, chr(64 + r), n, :price, "
                        "CASE WHEN r = 1 AND n = 1 THEN 'wheelchair' "
                        "WHEN r = 1 AND n = 2 THEN 'companion' ELSE 'none' END "
                        "FROM generate_series(1, :rows) r, generate_series(1, :across) n "
                        "ORDER BY r, n"
                    ),
                    {"event": slug, "area": area, "price": price, "rows": rows, "across": across},
                )
    print(f"Two shows are up. The concert sale opens in {args.opens_in} seconds.")


if __name__ == "__main__":
    main()
