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
        c.execute(text("TRUNCATE events, bank_charges RESTART IDENTITY CASCADE"))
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
    with TestClient(create_app(Settings(database_url=url, recover_every_seconds=0))) as c:
        yield c
