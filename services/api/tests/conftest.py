import itertools
import uuid
from collections.abc import Iterator
from pathlib import Path

import pytest
from alembic import command
from alembic.config import Config
from fastapi.testclient import TestClient
from sqlalchemy import Engine, create_engine, text
from testcontainers.postgres import PostgresContainer

from stagerush.config import Settings
from stagerush.main import create_app

ROOT = Path(__file__).parents[1]


@pytest.fixture(scope="session")
def url() -> Iterator[str]:
    with PostgresContainer("postgres:17.12-alpine", driver="psycopg") as pg:
        yield pg.get_connection_url()


@pytest.fixture(scope="session")
def engine(url: str) -> Engine:
    config = Config(ROOT / "alembic.ini")
    config.set_main_option("sqlalchemy.url", url)
    command.upgrade(config, "head")
    return create_engine(url)


@pytest.fixture
def db(engine: Engine) -> Engine:
    """One concert with ten $120 seats, ids 1 to 10."""
    with engine.begin() as c:
        c.execute(
            text("TRUNCATE events, fans, sign_in_codes, bank_charges RESTART IDENTITY CASCADE")
        )
        c.execute(
            text(
                "INSERT INTO events (id, kind, title, venue, starts_at) "
                "VALUES ('show', 'concert', 'Show', 'Hall', now() + interval '1 day')"
            )
        )
        c.execute(
            text(
                "INSERT INTO seats (event_id, area, row_name, number, price_cents) "
                "SELECT 'show', 'floor', 'A', n, 12000 FROM generate_series(1, 10) n"
            )
        )
    return engine


@pytest.fixture
def client(db: Engine, url: str) -> Iterator[TestClient]:
    # Recovery is called by hand in tests, so the background loop is off.
    settings = Settings(database_url=url, recover_every_seconds=0, demo_codes=True)
    with TestClient(create_app(settings)) as c:
        yield c


PHONES = itertools.count(2125550000)


class Fan:
    """One signed-in person. The test client shares one cookie jar, so each fan sends their own."""

    def __init__(self, client: TestClient, phone: str | None = None) -> None:
        self.client = client
        self.phone = phone or str(next(PHONES))
        code = client.post("/api/sign-in/code", json={"phone": self.phone}).json()["demo_code"]
        r = client.post("/api/sign-in", json={"phone": self.phone, "code": code})
        assert r.status_code == 204, r.text
        self.headers = {"Cookie": f"stagerush={r.cookies['stagerush']}"}
        client.cookies.clear()

    def get(self, path, **kw):
        return self.client.get(path, headers=self.headers, **kw)

    def post(self, path, json=None):
        return self.client.post(path, json=json, headers=self.headers)

    def hold(self, *seats):
        return self.post("/api/events/show/holds", {"seat_ids": list(seats)})

    def release(self, hold):
        return self.client.delete(f"/api/holds/{hold['id']}", headers=self.headers)

    def pay(self, hold, key=None, card="works", **extra):
        return self.client.post(
            f"/api/holds/{hold['id']}/pay",
            json={"card": card, **extra},
            headers={**self.headers, "Idempotency-Key": key or str(uuid.uuid4())},
        )

    def join(self):
        r = self.post("/api/events/show/line")
        assert r.status_code == 204, r.text
        return self

    def check(self):
        r = self.post("/api/events/show/line/check")
        assert r.status_code == 200, r.text
        return r.json()


@pytest.fixture
def new_fan(client):
    return lambda phone=None: Fan(client, phone)


@pytest.fixture
def fan(new_fan):
    return new_fan()
