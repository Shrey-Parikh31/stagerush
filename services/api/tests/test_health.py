from fastapi.testclient import TestClient

from stagerush.config import Settings
from stagerush.main import create_app

DOWN = "postgresql+psycopg://stagerush:s3cret-pw@127.0.0.1:1/stagerush"


def test_ready_with_a_database(client):
    assert client.get("/readyz").status_code == 200


def test_alive_but_not_ready_without_a_database():
    app = create_app(Settings(database_url=DOWN, recover_every_seconds=0))
    with TestClient(app, raise_server_exceptions=False) as c:
        assert c.get("/healthz").status_code == 200
        r = c.get("/readyz")
        assert r.status_code == 503
        assert "s3cret-pw" not in r.text
        assert c.get("/api/events").status_code == 503


def test_the_page_is_served(client):
    assert "StageRush" in client.get("/").text
