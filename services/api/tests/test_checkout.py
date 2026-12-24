"""The promises: one seat, one owner; one purchase, one charge. Run on a real Postgres."""

import time
import uuid
from concurrent.futures import ThreadPoolExecutor
from threading import Barrier

from sqlalchemy import text

from stagerush.adapters.postgres import PostgresStore
from stagerush.domain.pricing import quote


def hold(client, seats=(1,)):
    return client.post("/api/events/show/holds", json={"seat_ids": list(seats)})


def pay(client, h, key=None, card="works", **extra):
    return client.post(
        f"/api/holds/{h['id']}/pay",
        json={"card": card, **extra},
        headers={"X-Hold-Token": h["token"], "Idempotency-Key": key or str(uuid.uuid4())},
    )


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


def test_buying_a_ticket(client, db):
    h = hold(client).json()
    assert seat_status(client) == "held"
    r = pay(client, h, code="COMET10", gold=True)
    assert r.status_code == 200
    assert (r.json()["status"], r.json()["total_cents"]) == ("paid", 10300)
    assert len(r.json()["tickets"]) == 1
    assert seat_status(client) == "taken"
    assert scalar(db, "SELECT sum(amount_cents) FROM bank_charges WHERE approved") == 10300


def test_forty_fans_one_seat_one_winner(client):
    codes = [r.status_code for r in together(40, lambda _: hold(client))]
    assert sorted(codes) == [201] + [409] * 39


def test_loser_is_offered_the_closest_free_seats(client):
    hold(client, [5])
    r = hold(client, [5])
    assert r.status_code == 409
    assert {s["number"] for s in r.json()["nearby"]} == {4, 6}


def test_a_group_gets_every_seat_or_none(client):
    hold(client, [2])
    assert hold(client, [1, 2, 3]).status_code == 409
    assert (seat_status(client, 1), seat_status(client, 3)) == ("free", "free")


def test_overlapping_groups_never_deadlock_or_share(client):
    picks = [[1, 2, 3], [3, 2, 1], [2, 3, 4], [4, 3, 2]] * 5
    codes = [r.status_code for r in together(20, lambda i: hold(client, picks[i]))]
    assert sorted(codes) == [201] + [409] * 19


def test_tapping_pay_many_times_charges_once(client, db):
    h = hold(client).json()
    replies = together(15, lambda _: pay(client, h, key="same-key-1"))
    assert {r.json()["id"] for r in replies} == {replies[0].json()["id"]}
    assert scalar(db, "SELECT count(*) FROM bank_charges") == 1
    assert scalar(db, "SELECT count(*) FROM tickets") == 1


def test_tapping_pay_in_two_tabs_with_different_keys_charges_once(client, db):
    h = hold(client).json()
    together(10, lambda _: pay(client, h))
    assert scalar(db, "SELECT count(*) FROM bank_charges") == 1


def test_same_key_with_a_different_request_is_refused(client):
    h = hold(client).json()
    pay(client, h, key="same-key-1")
    assert pay(client, h, key="same-key-1", gold=True).status_code == 422


def test_an_expired_hold_goes_to_the_next_fan(client, db):
    late = hold(client).json()
    expire_holds(db)
    assert seat_status(client) == "free"
    assert hold(client).status_code == 201
    assert pay(client, late).status_code == 410
    assert scalar(db, "SELECT count(*) FROM bank_charges") == 0


def test_declined_card_keeps_the_seat_so_another_card_can_be_tried(client):
    h = hold(client).json()
    r = pay(client, h, card="declined")
    assert (r.status_code, r.json()["status"]) == (402, "failed")
    assert pay(client, h).json()["status"] == "paid"


def test_lost_bank_reply_keeps_the_seat_locked_then_recovers_with_one_charge(client, db):
    h = hold(client).json()
    r = pay(client, h, card="lost-reply")
    assert (r.status_code, r.json()["status"]) == (202, "pending")
    expire_holds(db)
    assert hold(client).status_code == 409
    client.app.state.checkout.recover(older_than_seconds=0)
    order = client.get(f"/api/orders/{r.json()['id']}", headers={"X-Hold-Token": h["token"]})
    assert order.json()["status"] == "paid"
    assert scalar(db, "SELECT count(*) FROM bank_charges") == 1


def test_strangers_cannot_touch_your_hold_or_ticket(client):
    h = hold(client).json()
    stranger = {**h, "token": "guess"}
    assert pay(client, stranger).status_code == 404
    bad = {"X-Hold-Token": "guess"}
    assert client.delete(f"/api/holds/{h['id']}", headers=bad).status_code == 404
    order = pay(client, h).json()
    assert client.get(f"/api/orders/{order['id']}", headers=bad).status_code == 404


def test_letting_go_frees_the_seat_but_not_after_paying(client):
    h = hold(client).json()
    mine = {"X-Hold-Token": h["token"]}
    assert client.delete(f"/api/holds/{h['id']}", headers=mine).status_code == 204
    assert seat_status(client) == "free"
    h = hold(client).json()
    pay(client, h)
    client.delete(f"/api/holds/{h['id']}", headers={"X-Hold-Token": h["token"]})
    assert seat_status(client) == "taken"


def test_bad_requests_are_refused(client):
    assert hold(client, []).status_code == 422
    assert hold(client, [1, 1]).status_code == 422
    assert hold(client, range(1, 8)).status_code == 422
    assert hold(client, [999]).status_code == 409
    assert client.get("/api/events/nope").status_code == 404
    h = hold(client).json()
    assert pay(client, h, code="FREE").status_code == 422
    assert seat_status(client) == "held"


def test_quote_matches_what_is_charged(client):
    h = hold(client, [1, 2]).json()
    q = client.get(
        f"/api/holds/{h['id']}/quote",
        params={"code": "COMET10", "gold": True},
        headers={"X-Hold-Token": h["token"]},
    ).json()
    assert q["total_cents"] == 24000 - 2400 - 500
    assert pay(client, h, code="COMET10", gold=True).json()["total_cents"] == q["total_cents"]


def test_hold_running_out_while_payment_starts_still_gets_every_ticket(db):
    store = PostgresStore(db)
    h = store.claim("show", [1, 2], "token", seconds=1)

    def slow_price(subtotal):
        time.sleep(1.2)  # the deadline passes between checking the seats and locking them in
        return quote(subtotal, None, gold=False)

    order = store.begin_payment(h.id, "token", "key-12345", "print", "works", slow_price)
    assert len(store.finish_payment(order.id, approved=True).tickets) == 2


def test_seats_held_together_share_one_deadline(client, db):
    hold(client, seats=(1, 2, 3, 4, 5, 6))
    assert scalar(db, "SELECT count(DISTINCT held_until) FROM seats WHERE status = 'held'") == 1
