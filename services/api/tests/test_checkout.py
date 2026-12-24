"""The promises: one seat, one owner; one purchase, one charge. Run on a real Postgres."""

import time
from concurrent.futures import ThreadPoolExecutor
from threading import Barrier

from sqlalchemy import text

from stagerush.adapters.postgres import PostgresStore
from stagerush.domain.pricing import quote


def scalar(db, sql):
    with db.connect() as c:
        return c.execute(text(sql)).scalar_one()


def seat_status(client, seat=1):
    seats = client.get("/api/events/show").json()["seats"]
    return next(s["status"] for s in seats if s["id"] == seat)


def expire_holds(db):
    with db.begin() as c:
        c.execute(text("UPDATE seats SET held_until = now() - interval '1 second'"))


def together(n, job):
    gate = Barrier(n)

    def run(i):
        gate.wait()
        return job(i)

    with ThreadPoolExecutor(n) as pool:
        return list(pool.map(run, range(n)))


def test_buying_a_ticket(client, db, fan):
    h = fan.hold(1).json()
    assert seat_status(client) == "held"
    r = fan.pay(h, code="COMET10", gold=True)
    assert r.status_code == 200
    assert (r.json()["status"], r.json()["total_cents"]) == ("paid", 10300)
    assert len(r.json()["tickets"]) == 1
    assert seat_status(client) == "taken"
    assert scalar(db, "SELECT sum(amount_cents) FROM bank_charges WHERE approved") == 10300


def test_forty_fans_one_seat_one_winner(new_fan):
    fans = [new_fan() for _ in range(40)]
    codes = [r.status_code for r in together(40, lambda i: fans[i].hold(1))]
    assert sorted(codes) == [201] + [409] * 39


def test_loser_is_offered_the_closest_free_seats(new_fan):
    new_fan().hold(5)
    r = new_fan().hold(5)
    assert r.status_code == 409
    assert {s["number"] for s in r.json()["nearby"]} == {4, 6}


def test_a_group_gets_every_seat_or_none(client, new_fan):
    new_fan().hold(2)
    assert new_fan().hold(1, 2, 3).status_code == 409
    assert (seat_status(client, 1), seat_status(client, 3)) == ("free", "free")


def test_overlapping_groups_never_deadlock_or_share(new_fan):
    picks = [[1, 2, 3], [3, 2, 1], [2, 3, 4], [4, 3, 2]] * 5
    fans = [new_fan() for _ in range(20)]
    codes = [r.status_code for r in together(20, lambda i: fans[i].hold(*picks[i]))]
    assert sorted(codes) == [201] + [409] * 19


def test_picking_again_swaps_the_seats_or_keeps_the_old_ones(client, new_fan):
    fan = new_fan()
    first = fan.hold(1, 2).json()
    assert fan.hold(2, 3).status_code == 201
    assert [seat_status(client, i) for i in (1, 2, 3)] == ["free", "held", "held"]
    assert fan.get(f"/api/holds/{first['id']}").status_code == 410
    new_fan().hold(5)
    assert fan.hold(4, 5).status_code == 409
    assert [seat_status(client, i) for i in (2, 3, 4)] == ["held", "held", "free"]


def test_two_fans_swapping_seats_with_each_other_never_deadlock(db, new_fan):
    fans = [new_fan() for _ in range(6)]
    for turn in range(15):
        codes = together(6, lambda i, t=turn: fans[i].hold((i + t) % 7 + 1, (i * 3 + t) % 3 + 8))
        assert {r.status_code for r in codes} <= {201, 409}
    held = "SELECT count(*) FROM seats WHERE status = 'held'"
    assert scalar(db, held) == 2 * scalar(
        db, "SELECT count(DISTINCT hold_id) FROM seats WHERE status = 'held'"
    )


def test_six_tickets_each_even_across_purchases_and_tabs(db, fan):
    fan.pay(fan.hold(1, 2, 3, 4).json())
    assert fan.hold(5, 6, 7).status_code == 403

    def buy(i):
        r = fan.hold(i + 5)
        return fan.pay(r.json()).status_code if r.status_code == 201 else r.status_code

    together(6, buy)
    assert scalar(db, "SELECT count(*) FROM tickets") <= 6


def test_tapping_pay_many_times_charges_once(db, fan):
    h = fan.hold(1).json()
    replies = together(15, lambda _: fan.pay(h, key="same-key-1"))
    assert {r.json()["id"] for r in replies} == {replies[0].json()["id"]}
    assert scalar(db, "SELECT count(*) FROM bank_charges") == 1
    assert scalar(db, "SELECT count(*) FROM tickets") == 1


def test_tapping_pay_in_two_tabs_with_different_keys_charges_once(db, fan):
    h = fan.hold(1).json()
    together(10, lambda _: fan.pay(h))
    assert scalar(db, "SELECT count(*) FROM bank_charges") == 1


def test_same_key_with_a_different_request_is_refused(fan):
    h = fan.hold(1).json()
    fan.pay(h, key="same-key-1")
    assert fan.pay(h, key="same-key-1", gold=True).status_code == 422


def test_an_expired_hold_goes_to_the_next_fan(client, db, new_fan):
    late = new_fan()
    h = late.hold(1).json()
    expire_holds(db)
    assert seat_status(client) == "free"
    assert late.get(f"/api/holds/{h['id']}").status_code == 410
    assert new_fan().hold(1).status_code == 201
    assert late.pay(h).status_code == 410
    assert scalar(db, "SELECT count(*) FROM bank_charges") == 0


def test_declined_card_keeps_the_seat_so_another_card_can_be_tried(fan):
    h = fan.hold(1).json()
    r = fan.pay(h, card="declined")
    assert (r.status_code, r.json()["status"]) == (402, "failed")
    assert fan.get(f"/api/holds/{h['id']}").json()["order"] is None
    assert fan.pay(h).json()["status"] == "paid"


def test_lost_bank_reply_keeps_the_seat_locked_then_recovers_with_one_charge(client, db, new_fan):
    fan = new_fan()
    h = fan.hold(1).json()
    r = fan.pay(h, card="lost-reply")
    assert (r.status_code, r.json()["status"]) == (202, "pending")
    expire_holds(db)
    assert new_fan().hold(1).status_code == 409
    assert fan.get(f"/api/holds/{h['id']}").json()["order"]["status"] == "pending"
    assert [o["status"] for o in fan.get("/api/orders").json()] == ["pending"]
    client.app.state.checkout.recover(older_than_seconds=0)
    order = fan.get(f"/api/orders/{r.json()['id']}")
    assert order.json()["status"] == "paid"
    assert scalar(db, "SELECT count(*) FROM bank_charges") == 1


def test_strangers_cannot_see_or_touch_your_hold_or_ticket(client, new_fan):
    fan, stranger = new_fan(), new_fan()
    h = fan.hold(1).json()
    assert stranger.pay(h).status_code == 404
    assert stranger.release(h).status_code == 404
    assert stranger.get(f"/api/holds/{h['id']}").status_code == 404
    assert stranger.get(f"/api/holds/{h['id']}/quote").status_code == 404
    order = fan.pay(h).json()
    assert stranger.get(f"/api/orders/{order['id']}").status_code == 404
    assert stranger.get("/api/orders").json() == []
    assert client.get(f"/api/orders/{order['id']}").status_code == 401
    assert client.get("/api/orders").status_code == 401


def test_tickets_follow_the_person_to_another_device(db, new_fan):
    phone = "9876543210"
    order = new_fan(phone)
    order = order.pay(order.hold(1).json()).json()
    with db.begin() as c:
        c.execute(text("DELETE FROM sign_in_codes"))
    assert [o["id"] for o in new_fan(phone).get("/api/orders").json()] == [order["id"]]


def test_letting_go_frees_the_seat_but_not_after_paying(client, fan):
    h = fan.hold(1).json()
    assert fan.release(h).status_code == 204
    assert seat_status(client) == "free"
    h = fan.hold(1).json()
    fan.pay(h)
    fan.release(h)
    assert seat_status(client) == "taken"


def test_bad_requests_are_refused(client, fan):
    assert fan.hold().status_code == 422
    assert fan.hold(1, 1).status_code == 422
    assert fan.hold(*range(1, 8)).status_code == 422
    assert fan.hold(999).status_code == 409
    assert client.get("/api/events/nope").status_code == 404
    h = fan.hold(1).json()
    assert fan.pay(h, code="FREE").status_code == 422
    assert seat_status(client) == "held"


def test_quote_matches_what_is_charged(fan):
    h = fan.hold(1, 2).json()
    q = fan.get(f"/api/holds/{h['id']}/quote", params={"code": "COMET10", "gold": True}).json()
    assert q["total_cents"] == 24000 - 2400 - 500
    assert fan.pay(h, code="COMET10", gold=True).json()["total_cents"] == q["total_cents"]


def test_hold_running_out_while_payment_starts_still_gets_every_ticket(db, fan):
    store = PostgresStore(db)
    me = scalar(db, "SELECT id FROM fans")
    h = store.claim("show", [1, 2], me, seconds=1)

    def slow_price(subtotal):
        time.sleep(1.2)  # the deadline passes between checking the seats and locking them in
        return quote(subtotal, None, gold=False)

    order = store.begin_payment(h.id, me, "key-12345", "print", "works", slow_price)
    assert len(store.finish_payment(order.id, approved=True).tickets) == 2


def test_seats_held_together_share_one_deadline(db, fan):
    fan.hold(1, 2, 3, 4, 5, 6)
    assert scalar(db, "SELECT count(DISTINCT held_until) FROM seats WHERE status = 'held'") == 1
