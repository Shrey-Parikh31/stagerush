"""The waiting line: a fair draw, a real place, and a few shoppers at a time."""

from hashlib import sha256

import pytest
from sqlalchemy import text
from test_checkout import pay, scalar, together


def run(db, sql, **values):
    with db.begin() as c:
        c.execute(text(sql), values)


def open_sale(db):
    run(db, "UPDATE events SET on_sale_at = clock_timestamp() - interval '1 second'")


@pytest.fixture
def sale(client, db):
    """The same ten seats, but two shoppers at a time and not open yet."""
    run(db, "UPDATE events SET room = 2, on_sale_at = clock_timestamp() + interval '1 hour'")
    return client


def join(client):
    r = client.post("/api/events/show/line")
    assert r.status_code == 201
    return r.json()["token"]


def check(client, token):
    r = client.post("/api/line", headers={"X-Line-Token": token})
    assert r.status_code == 200
    return r.json()


def hold(client, seats, token=None):
    headers = {"X-Line-Token": token} if token else {}
    return client.post("/api/events/show/holds", json={"seat_ids": seats}, headers=headers)


def inside(client, tokens):
    return [t for t in tokens if check(client, t)["state"] == "in"]


def test_nobody_buys_before_it_opens_or_without_a_turn(sale, db):
    fan = join(sale)
    status = check(sale, fan)
    assert status["state"] == "soon"
    assert "ahead" not in status
    assert hold(sale, [1], fan).status_code == 403
    open_sale(db)
    assert hold(sale, [1]).status_code == 403
    assert hold(sale, [1], "guess").status_code == 403
    assert check(sale, fan)["state"] == "in"
    assert hold(sale, [1], fan).status_code == 201


def test_being_early_or_fast_does_not_decide_the_order(sale, db):
    fans = [join(sale) for _ in range(30)]
    open_sale(db)
    late = join(sale)
    assert check(sale, late)["ahead"] >= 28
    with db.connect() as c:
        order = list(c.execute(text("SELECT place FROM line_places ORDER BY seen_at")).scalars())
    assert len(fans) == 30
    assert order != sorted(order)
    assert max(order) == order[-1]


def test_a_crowd_coming_back_at_once_never_overfills_the_shop(sale, db):
    fans = [join(sale) for _ in range(20)]
    open_sale(db)
    for _ in range(10):
        run(db, "UPDATE line_places SET turn_until = NULL, seen_at = now() - interval '5 minutes'")
        together(20, lambda i: check(sale, fans[i]))
        assert scalar(db, "SELECT count(*) FROM line_places WHERE turn_until IS NOT NULL") == 2


def test_paying_ends_the_turn_and_lets_the_next_fan_in(sale, db):
    fans = [join(sale) for _ in range(4)]
    open_sale(db)
    first = inside(sale, fans + fans)[0]
    assert pay(sale, hold(sale, [1], first).json()).status_code == 200
    assert check(sale, first)["state"] == "over"
    assert hold(sale, [2], first).status_code == 403
    assert len(inside(sale, fans + fans)) >= 2


def test_running_out_of_time_lets_the_next_fan_in(sale, db):
    fans = [join(sale) for _ in range(3)]
    open_sale(db)
    slow = set(inside(sale, fans + fans))
    run(
        db,
        "UPDATE line_places SET turn_until = now() - interval '1 second' WHERE turn_until > now()",
    )
    assert set(inside(sale, fans + fans)) == set(fans) - slow


def test_a_fan_who_drops_off_is_skipped_but_keeps_their_place(sale, db):
    fans = [join(sale) for _ in range(3)]
    run(db, "UPDATE events SET room = 1")
    open_sale(db)
    with db.connect() as c:
        rows = c.execute(text("SELECT token_hash FROM line_places ORDER BY place")).scalars()
        order = {h: i for i, h in enumerate(rows)}
    first, second, third = sorted(fans, key=lambda t: order[sha256(t.encode()).hexdigest()])
    run(db, "UPDATE line_places SET seen_at = now() - interval '5 minutes'")
    assert check(sale, second)["state"] == "in"
    assert check(sale, third)["state"] == "waiting"
    run(db, "UPDATE line_places SET turn_until = now() WHERE turn_until > now()")
    assert check(sale, first)["state"] == "in"
    assert check(sale, third)["state"] == "waiting"


def test_four_tickets_for_one_fan_even_from_many_tabs(sale, db):
    fan = join(sale)
    open_sale(db)
    check(sale, fan)
    codes = [r.status_code for r in together(8, lambda i: hold(sale, [i + 1], fan))]
    assert sorted(codes) == [201] * 4 + [403] * 4


def test_no_more_fans_are_let_in_than_there_are_seats(sale, db):
    fans = [join(sale) for _ in range(3)]
    run(db, "DELETE FROM seats WHERE id > 1")
    open_sale(db)
    first = inside(sale, fans + fans)
    assert len(set(first)) == 1
    pay(sale, hold(sale, [1], first[0]).json())
    rest = [t for t in fans if t != first[0]]
    assert {check(sale, t)["state"] for t in rest} == {"sold_out"}


def test_a_stranger_has_no_place_and_a_show_without_a_line_has_none_to_give(client):
    assert client.post("/api/line", headers={"X-Line-Token": "guess"}).status_code == 404
    assert client.post("/api/events/show/line").status_code == 404
    assert client.post("/api/events/nope/line").status_code == 404
    assert hold(client, [1]).status_code == 201
