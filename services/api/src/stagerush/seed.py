"""Pretend shows. Deletes every order first, so it only runs on this machine and with --reset."""

import argparse
from dataclasses import dataclass

from sqlalchemy import create_engine, text
from sqlalchemy.engine import make_url

from stagerush.config import Settings

# area name, rows, seats in a row, price in US cents. Movie rows count on from one area to the next.
Area = tuple[str, int, int, int]


def hall(floor: int, sides: int, balcony: int) -> list[Area]:
    return [
        ("floor", 6, 10, floor * 100),
        ("left", 4, 9, sides * 100),
        ("right", 4, 9, sides * 100),
        ("balcony", 4, 12, balcony * 100),
    ]


def screen(front: int, middle: int, back: int) -> list[Area]:
    return [
        ("front", 2, 12, front * 100),
        ("middle", 3, 10, middle * 100),
        ("back", 3, 10, back * 100),
    ]


@dataclass(frozen=True)
class Show:
    id: str
    kind: str
    title: str
    venue: str
    city: str
    days: int  # from today
    hour: int  # on that city's clock
    details: str
    about: str
    areas: list[Area]
    room: int | None = None  # shoppers at a time. None means no waiting line.


ZONES = {
    "New York": "America/New_York",
    "Chicago": "America/Chicago",
    "Austin": "America/Chicago",
    "Los Angeles": "America/Los_Angeles",
}
SHOWS = [
    Show(
        "paper-comets",
        "concert",
        "Paper Comets",
        "Harbor Hall",
        "New York",
        7,
        19,
        "Indie rock, 2 hr, ages 16 and up",
        "The Low Orbit tour comes home for one night, with the full band and the whole of the "
        "new record.",
        hall(125, 85, 49),
        room=40,
    ),
    Show(
        "lake-letters",
        "concert",
        "The Lake Letters",
        "Lakeline Theater",
        "Chicago",
        12,
        20,
        "Indie folk, 1 hr 45 min, all ages",
        "Two voices, a pump organ and a string trio. A quiet, seated evening of songs written "
        "during one long winter by the water.",
        hall(55, 40, 25),
    ),
    Show(
        "gravel-sunday",
        "concert",
        "Gravel Sunday",
        "Caliche Amphitheater",
        "Austin",
        19,
        18,
        "Country rock, 2 hr 30 min, all ages",
        "Pedal steel, slide guitar and road songs, played as the sun goes down over the hills.",
        hall(65, 45, 29),
    ),
    Show(
        "midnight-freeway",
        "concert",
        "Midnight Freeway",
        "Palm Court Theater",
        "Los Angeles",
        26,
        20,
        "Electronic, 2 hr, ages 18 and up",
        "Eleven musicians, four synthesizers and one long set that never stops moving.",
        hall(79, 59, 39),
    ),
    Show(
        "moon-heist",
        "movie",
        "The Moon Heist",
        "Lantern Cinema, screen 2",
        "Chicago",
        2,
        19,
        "Thriller, 2 hr 8 min, ages 13 and up",
        "Four retired engineers plan the one robbery nobody can chase them for.",
        screen(9, 16, 13),
    ),
    Show(
        "last-local",
        "movie",
        "The Last Local",
        "Tenpenny Cinema, screen 1",
        "New York",
        1,
        21,
        "Mystery, 1 hr 52 min, ages 16 and up",
        "The last train of the night leaves on time. One passenger is missing by the next stop.",
        screen(10, 17, 14),
    ),
    Show(
        "salt-road",
        "movie",
        "Salt Road",
        "Marigold Cinema, screen 3",
        "Los Angeles",
        3,
        17,
        "Drama, 2 hr 15 min, all ages, English and Spanish with subtitles",
        "A truck driver and his daughter cross the salt flats with a load they were told not "
        "to open.",
        screen(9, 15, 12),
    ),
    Show(
        "map-maker",
        "movie",
        "The Map Maker",
        "Orbit Cinema, screen 5",
        "Austin",
        4,
        18,
        "Adventure, 1 hr 58 min, all ages",
        "An island appears on an old survey and nowhere else. Someone has to go and look.",
        screen(10, 16, 13),
    ),
]


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--reset", action="store_true")
    parser.add_argument(
        "--opens-in", type=int, default=60, help="seconds until the Paper Comets sale"
    )
    args = parser.parse_args()
    url = Settings().database_url.get_secret_value()
    if not args.reset or make_url(url).host not in ("127.0.0.1", "localhost"):
        parser.error("this deletes every order: use --reset, on a local database only")
    with create_engine(url).begin() as c:
        c.execute(
            text("TRUNCATE events, holds, bank_charges, sign_in_codes RESTART IDENTITY CASCADE")
        )
        for show in SHOWS:
            c.execute(
                text(
                    "INSERT INTO events (id, kind, title, venue, city, details, about, timezone, "
                    "starts_at, room, on_sale_at) "
                    "VALUES (:id, :kind, :title, :venue, :city, :details, :about, :zone, "
                    "(date_trunc('day', now() AT TIME ZONE :zone) "
                    "+ make_interval(days => :days, hours => :hour)) AT TIME ZONE :zone, "
                    ":room, CASE WHEN CAST(:room AS int) IS NOT NULL "
                    "THEN clock_timestamp() + make_interval(secs => :opens) END)"
                ),
                {**vars(show), "zone": ZONES[show.city], "opens": args.opens_in},
            )
            above = 0
            for area, rows, across, price in show.areas:
                # Each area starts with a wheelchair space and the companion seat beside it.
                c.execute(
                    text(
                        "INSERT INTO seats (event_id, area, row_name, number, price_cents, access) "
                        "SELECT :event, :area, chr(64 + :above + r), n, :price, "
                        "CASE WHEN r = 1 AND n = 1 THEN 'wheelchair' "
                        "WHEN r = 1 AND n = 2 THEN 'companion' ELSE 'none' END "
                        "FROM generate_series(1, :rows) r, generate_series(1, :across) n "
                        "ORDER BY r, n"
                    ),
                    {
                        "event": show.id,
                        "area": area,
                        "price": price,
                        "rows": rows,
                        "across": across,
                        "above": above,
                    },
                )
                if show.kind == "movie":
                    above += rows
    print(f"{len(SHOWS)} shows are up. The Paper Comets sale opens in {args.opens_in} seconds.")


if __name__ == "__main__":
    main()
