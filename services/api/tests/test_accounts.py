"""Signing in with a phone: one number is one person, and codes cannot be guessed or reused."""

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import text
from test_checkout import scalar, together

from stagerush.config import Settings
from stagerush.domain.phone import BadPhone, mobile
from stagerush.main import create_app

PHONE = "2125550123"


def ask(client, phone=PHONE):
    return client.post("/api/sign-in/code", json={"phone": phone})


def enter(client, code, phone=PHONE):
    return client.post("/api/sign-in", json={"phone": phone, "code": code})


def wrong(code):
    return f"{(int(code) + 1) % 1_000_000:06}"


def later(db, wait):
    with db.begin() as c:
        c.execute(
            text(
                "UPDATE sign_in_codes SET sent_at = sent_at - CAST(:w AS interval), "
                "expires_at = expires_at - CAST(:w AS interval), "
                "sends_since = sends_since - CAST(:w AS interval)"
            ),
            {"w": wait},
        )


@pytest.mark.parametrize(
    "typed",
    ["2125550123", "+1 212 555 0123", "212-555-0123", "12125550123", " (212) 555-0123 "],
)
def test_every_way_of_typing_a_number_is_one_account(typed):
    assert mobile(typed) == "+12125550123"


def test_an_indian_number_works_with_its_country_code():
    assert mobile("+91 98765 43210") == "+919876543210"
    assert mobile("9876543210") == "+19876543210"


@pytest.mark.parametrize(
    "typed",
    [
        *["", "12345", "1125550123", "2121550123", "21255501234", "212555abcd", "+44 20 7946 0123"],
        *["+91 58765 43210", "०१२५५५०१२३"],
    ],
)
def test_other_numbers_are_refused(client, typed):
    with pytest.raises(BadPhone):
        mobile(typed)
    assert ask(client, typed).status_code == 422


def test_signing_in_and_out(client):
    assert client.get("/api/me").json() is None
    r = enter(client, ask(client).json()["demo_code"])
    assert r.status_code == 204
    cookie = r.headers["set-cookie"].lower()
    assert "httponly" in cookie
    assert "samesite=lax" in cookie
    old = client.cookies["stagerush"]
    assert client.get("/api/me").json() == {"phone": "+12125550123", "holds": [], "lines": []}
    assert client.post("/api/sign-out").status_code == 204
    assert client.get("/api/me").json() is None
    # The copy of the cookie is dead too, not only forgotten by this browser.
    assert client.get("/api/me", headers={"Cookie": f"stagerush={old}"}).json() is None


def test_wrong_guesses_are_counted_and_then_even_the_right_code_fails(client, db):
    code = ask(client).json()["demo_code"]
    codes = [r.status_code for r in together(12, lambda _: enter(client, wrong(code)))]
    assert sorted(codes) == [410] * 7 + [422] * 5
    assert enter(client, code).status_code == 410


def test_a_code_works_once_even_if_sent_twice_at_the_same_moment(client, db):
    code = ask(client).json()["demo_code"]
    codes = [r.status_code for r in together(4, lambda _: enter(client, code))]
    assert codes.count(204) == 1
    assert scalar(db, "SELECT count(*) FROM fans") == 1


def test_an_old_code_is_dead(client, db):
    code = ask(client).json()["demo_code"]
    later(db, "6 minutes")
    assert enter(client, code).status_code == 410


def test_codes_cannot_be_asked_for_too_fast_or_too_often(client, db):
    assert ask(client).status_code == 200
    assert ask(client).status_code == 429
    for _ in range(4):
        later(db, "31 seconds")
        assert ask(client).status_code == 200
    later(db, "31 seconds")
    assert ask(client).status_code == 429
    later(db, "1 hour")
    assert ask(client).status_code == 200


def test_an_expired_session_is_signed_out(client, db):
    enter(client, ask(client).json()["demo_code"])
    with db.begin() as c:
        c.execute(text("UPDATE sessions SET expires_at = now()"))
    assert client.get("/api/me").json() is None


def test_codes_and_cookies_are_never_stored_as_they_are(client, db):
    code = ask(client).json()["demo_code"]
    enter(client, code)
    assert scalar(db, "SELECT code_hash FROM sign_in_codes") != code
    assert scalar(db, "SELECT token_hash FROM sessions") != client.cookies["stagerush"]


def test_without_the_demo_switch_no_code_is_made_or_shown(db, url):
    with TestClient(create_app(Settings(database_url=url, recover_every_seconds=0))) as c:
        r = ask(c)
        assert r.status_code == 503
        assert "demo_code" not in r.text
    assert scalar(db, "SELECT count(*) FROM sign_in_codes") == 0


def test_nothing_is_held_or_joined_without_signing_in(client):
    assert client.post("/api/events/show/holds", json={"seat_ids": [1]}).status_code == 401
    assert client.post("/api/events/show/line").status_code == 401
    assert client.post("/api/events/show/line/check").status_code == 401


def test_me_shows_what_is_going_on_from_any_device(db, fan):
    h = fan.hold(1, 2).json()
    [mine] = fan.get("/api/me").json()["holds"]
    assert (mine["id"], mine["event_id"], mine["seat_ids"]) == (h["id"], "show", [1, 2])
    assert 0 < mine["seconds"] <= 120
    with db.begin() as c:
        c.execute(text("UPDATE events SET room = 2, on_sale_at = now() + interval '1 hour'"))
    fan.join()
    assert fan.get("/api/me").json()["lines"] == ["show"]
