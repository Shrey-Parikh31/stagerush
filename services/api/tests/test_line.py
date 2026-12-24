"""The waiting line: a fair draw, one place per person, and a few shoppers at a time."""

import pytest
from sqlalchemy import text
from test_checkout import scalar, together


def run(db, sql, **values):
    with db.begin() as c:
        c.execute(text(sql), values)


def open_sale(db):
    run(db, "UPDATE events SET on_sale_at = clock_timestamp() - interval '1 second'")


@pytest.fixture
def sale(client, db):
    """The same ten seats, but two shoppers at a time and not open yet."""
    run(db, "UPDATE events SET room = 2, on_sale_at = clock_timestamp() + interval '1 hour'")


@pytest.fixture
def crowd(sale, new_fan):
    return lambda n: [new_fan().join() for _ in range(n)]


def inside(fans):
    """Everyone checks in twice, so a place that opened during the first round is filled."""
    for f in fans:
        f.check()
    return [f for f in fans if f.check()["state"] == "in"]


def places(db):
    sql = "SELECT f.phone, l.place FROM line_places l JOIN fans f ON f.id = l.fan_id"
    with db.connect() as c:
        return {r.phone: r.place for r in c.execute(text(sql))}


def test_nobody_buys_before_it_opens_or_without_a_turn(crowd, db, new_fan):
    [fan] = crowd(1)
    status = fan.check()
    assert status["state"] == "soon"
    assert "ahead" not in status
    assert fan.hold(1).status_code == 403
    open_sale(db)
    assert new_fan().hold(1).status_code == 403
    assert fan.check()["state"] == "in"
    assert fan.hold(1).status_code == 201


def test_being_early_or_fast_does_not_decide_the_order(crowd, db, new_fan):
    fans = crowd(30)
    drawn = [places(db)["+91" + f.phone] for f in fans]
    open_sale(db)
    late = new_fan().join()
    assert late.check()["ahead"] >= 28
    assert drawn != sorted(drawn)
    assert max(drawn) < 1 < places(db)["+91" + late.phone]


def test_joining_again_never_gives_a_new_draw(crowd, db):
    [fan] = crowd(1)
    before = places(db)
    together(8, lambda _: fan.join())
    open_sale(db)
    fan.join()
    assert places(db) == before


def test_a_second_turn_starts_at_the_back_and_stops_at_four_tickets(crowd, db):
    fan, *others = crowd(5)
    run(
        db,
        "UPDATE line_places l SET place = 0 FROM fans f WHERE f.id = l.fan_id AND f.phone = :p",
        p="+91" + fan.phone,
    )
    open_sale(db)
    assert fan.check() == {"state": "in", "seconds": 300, "can_buy": 4}
    assert fan.pay(fan.hold(1, 2, 3).json()).status_code == 200
    assert fan.check() == {"state": "over", "can_buy": 1}
    fan.join()
    assert max(places(db), key=places(db).get) == "+91" + fan.phone
    run(db, "UPDATE events SET room = 10")
    assert fan in inside([*others, fan])
    assert fan.hold(4, 5).status_code == 403
    assert fan.pay(fan.hold(4).json()).status_code == 200
    assert fan.post("/api/events/show/line").status_code == 403


def test_a_crowd_coming_back_at_once_never_overfills_the_shop(crowd, db):
    fans = crowd(20)
    open_sale(db)
    for _ in range(10):
        run(db, "UPDATE line_places SET turn_until = NULL, seen_at = now() - interval '5 minutes'")
        together(20, lambda i: fans[i].check())
        assert scalar(db, "SELECT count(*) FROM line_places WHERE turn_until IS NOT NULL") == 2


def test_paying_ends_the_turn_and_lets_the_next_fan_in(crowd, db):
    fans = crowd(4)
    open_sale(db)
    first = inside(fans)[0]
    assert first.pay(first.hold(1).json()).status_code == 200
    assert first.check()["state"] == "over"
    assert first.hold(2).status_code == 403
    assert len(inside(fans)) == 2


def test_running_out_of_time_lets_the_next_fan_in(crowd, db):
    fans = crowd(3)
    open_sale(db)
    slow = set(inside(fans))
    run(
        db,
        "UPDATE line_places SET turn_until = now() - interval '1 second' WHERE turn_until > now()",
    )
    assert set(inside(fans)) == set(fans) - slow


def test_a_fan_who_drops_off_is_skipped_but_keeps_their_place(crowd, db):
    fans = crowd(3)
    run(db, "UPDATE events SET room = 1")
    open_sale(db)
    order = places(db)
    first, second, third = sorted(fans, key=lambda f: order["+91" + f.phone])
    run(db, "UPDATE line_places SET seen_at = now() - interval '5 minutes'")
    assert second.check()["state"] == "in"
    assert third.check()["state"] == "waiting"
    run(db, "UPDATE line_places SET turn_until = now() WHERE turn_until > now()")
    assert first.check()["state"] == "in"
    assert third.check()["state"] == "waiting"


def test_four_tickets_for_one_fan_even_from_many_tabs(crowd, db):
    [fan] = crowd(1)
    open_sale(db)
    fan.check()
    assert fan.hold(1, 2, 3, 4, 5).status_code == 403

    def buy(i):
        r = fan.hold(i + 1, i + 2)
        return fan.pay(r.json()) if r.status_code == 201 else r

    together(8, buy)
    assert 2 <= scalar(db, "SELECT count(*) FROM tickets") <= 4


def test_no_more_fans_are_let_in_than_there_are_seats(crowd, db):
    fans = crowd(3)
    run(db, "DELETE FROM seats WHERE id > 1")
    open_sale(db)
    [first] = inside(fans)
    first.pay(first.hold(1).json())
    assert {f.check()["state"] for f in fans} == {"sold_out"}


def test_no_place_to_check_and_no_line_to_join(client, fan):
    assert fan.post("/api/events/show/line/check").status_code == 404
    assert fan.post("/api/events/show/line").status_code == 404
    assert fan.post("/api/events/nope/line").status_code == 404
    assert fan.hold(1).status_code == 201
