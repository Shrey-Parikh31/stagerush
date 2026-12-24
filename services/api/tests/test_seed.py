"""The pretend shows start at the hour their own city's clock says."""

from datetime import datetime
from zoneinfo import ZoneInfo

from stagerush import seed


def test_every_show_starts_on_its_own_citys_clock(client, url, monkeypatch):
    monkeypatch.setenv("STAGERUSH_DATABASE_URL", url)
    monkeypatch.setattr("sys.argv", ["seed", "--reset"])
    seed.main()
    shows = {s["id"]: s for s in client.get("/api/events").json()}
    assert len(shows) == len(seed.SHOWS)
    for s in seed.SHOWS:
        got = shows[s.id]
        local = datetime.fromisoformat(got["starts_at"]).astimezone(ZoneInfo(got["timezone"]))
        assert (s.id, local.hour, local.minute) == (s.id, s.hour, 0)
    assert {s["timezone"] for s in shows.values()} == {
        *["America/New_York", "America/Chicago", "America/Los_Angeles"]
    }
