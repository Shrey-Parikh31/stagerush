"""Things a normal customer never does, and the exact edges of every limit."""

import random
import time
from concurrent.futures import ThreadPoolExecutor

import pytest
from sqlalchemy import text
from test_checkout import scalar, seat_status, together
from test_line import open_sale, run

from stagerush.verify import MUST_BE_ZERO

JSON = {"Content-Type": "application/json"}


def wait_until_blocked(db, n):
    """Until n requests are waiting for a database lock, or two seconds have passed."""
    for _ in range(200):
        if (
            scalar(
                db,
                "SELECT count(*) FROM pg_stat_activity WHERE wait_event_type = 'Lock' "
                "AND datname = current_database()",
            )
            >= n
        ):
            return
        time.sleep(0.01)


def test_paying_in_one_tab_while_picking_in_another_never_beats_the_limit(db, fan):
    first = fan.hold(7, 8, 9, 10).json()
    with ThreadPoolExecutor(2) as pool:
        with db.begin() as slow:  # keeps the second tab waiting halfway through its pick
            slow.execute(text("SELECT 1 FROM seats WHERE id = 1 FOR UPDATE"))
            pick = pool.submit(fan.hold, 1, 2, 3, 4)
            wait_until_blocked(db, 1)
            pay = pool.submit(fan.pay, first)
            wait_until_blocked(db, 2)
        pay.result()
        second = pick.result()
    if second.status_code == 201:
        fan.pay(second.json())
    assert scalar(db, "SELECT count(*) FROM tickets") <= 6


@pytest.mark.parametrize("name", ["%00", "a%00b", "%ff%fe", "a" * 5000, "%F0%9F%8E%B8", "' OR 1=1"])
def test_strange_show_names_are_just_not_found(fan, name):
    assert fan.get(f"/api/events/{name}").status_code == 404
    assert fan.post(f"/api/events/{name}/line").status_code == 404
    assert fan.post(f"/api/events/{name}/line/check").status_code == 404
    assert fan.post(f"/api/events/{name}/holds", {"seat_ids": [1]}).status_code in (404, 409)


@pytest.mark.parametrize(
    "seats",
    ["[1e999]", "[NaN]", '["\\ud800"]', "[1.5]", "[null]", "[]", "[1,1]", "{}", "[1,2,3,4,5,6,7]"],
)
def test_nonsense_seats_are_refused_with_a_reason(client, fan, seats):
    r = client.post(
        "/api/events/show/holds", content=f'{{"seat_ids":{seats}}}', headers=fan.headers | JSON
    )
    assert r.status_code == 422
    assert r.json()


@pytest.mark.parametrize("seat", [0, -1, 11, 2**63 - 1, 2**63, 10**40])
def test_seats_that_do_not_exist_cannot_be_held(fan, seat):
    assert fan.hold(1, seat).status_code == 409
    assert seat_status(fan.client, 1) == "free"


@pytest.mark.parametrize(
    "bad", ['"\\ud800"', '"\\u0000"', '""', "null", "5", '"' + "9" * 5000 + '"']
)
def test_nonsense_phones_codes_and_promo_codes_are_refused(client, fan, bad):
    def send(path, body, **headers):
        return client.post(path, content=body, headers=fan.headers | JSON | headers).status_code

    hold = fan.hold(1).json()
    assert send("/api/sign-in/code", f'{{"phone":{bad}}}') == 422
    assert send("/api/sign-in", f'{{"phone":"2125550123","code":{bad}}}') == 422
    if bad != "null":  # no promo code is fine
        pay = f'{{"card":"works","code":{bad}}}'
        key = {"Idempotency-Key": "some-key-1"}
        assert send(f"/api/holds/{hold['id']}/pay", pay, **key) == 422
    assert (
        send(f"/api/holds/{hold['id']}/pay", '{"card":"works"}', **{"Idempotency-Key": "x"}) == 422
    )
    assert seat_status(client, 1) == "held"


def test_a_seat_from_another_show_cannot_be_held(db, fan):
    run(
        db,
        "INSERT INTO events (id, kind, title, venue, starts_at) "
        "VALUES ('other', 'movie', 'Other', 'Hall', now() + interval '1 day')",
    )
    assert fan.post("/api/events/other/holds", {"seat_ids": [1]}).status_code == 409


def test_exactly_six_tickets_and_not_one_more(db, fan):
    assert fan.pay(fan.hold(1, 2, 3, 4, 5).json()).status_code == 200
    assert fan.hold(6, 7).status_code == 403
    assert fan.pay(fan.hold(6).json()).status_code == 200
    assert fan.hold(7).status_code == 403


def test_a_show_that_has_started_sells_nothing(db, fan):
    hold = fan.hold(1).json()
    run(db, "UPDATE events SET starts_at = clock_timestamp()")
    assert fan.hold(2).status_code == 410
    assert fan.pay(hold).status_code == 200  # they were already at the till
    run(db, "UPDATE events SET room = 2, on_sale_at = clock_timestamp()")
    assert fan.post("/api/events/show/line").status_code == 410


@pytest.mark.parametrize(("ago", "state"), [(85, "in"), (91, "waiting")])
def test_ninety_seconds_away_is_the_limit(client, db, new_fan, ago, state):
    run(db, "UPDATE events SET room = 1, on_sale_at = clock_timestamp() + interval '1 hour'")
    first, second = new_fan().join(), new_fan().join()
    open_sale(db)
    run(
        db,
        "UPDATE line_places l SET place = CASE WHEN f.phone = :p THEN 0 ELSE 1 END, "
        "seen_at = clock_timestamp() - make_interval(secs => :ago) "
        "FROM fans f WHERE f.id = l.fan_id",
        p="+1" + first.phone,
        ago=ago,
    )
    assert second.check()["state"] == ("waiting" if state == "in" else "in")
    assert first.check()["state"] == state


def test_one_broken_payment_does_not_stop_the_others_from_recovering(client, db, new_fan):
    broken, fine = new_fan(), new_fan()
    broken.pay(broken.hold(1).json(), card="lost-reply")
    # The bank remembers another amount, so asking again about this one always fails.
    run(db, "UPDATE bank_charges SET amount_cents = 1")
    fine.pay(fine.hold(2).json(), card="lost-reply")
    client.app.state.checkout.recover(older_than_seconds=0)
    assert seat_status(client, 1) == "held"
    assert seat_status(client, 2) == "taken"


def test_a_hundred_stuck_payments_do_not_starve_the_next_one(client, db, fan):
    fan.pay(fan.hold(1).json(), card="lost-reply")
    run(
        db,
        "WITH h AS (INSERT INTO holds (id, fan_id) SELECT gen_random_uuid(), f.id "
        "FROM fans f, generate_series(1, 150) RETURNING id) "
        "INSERT INTO orders (id, hold_id, key, fingerprint, card, status, total_cents, created_at) "
        "SELECT gen_random_uuid(), id, 'k', '', 'works', 'pending', 1, now() - interval '1 day' "
        "FROM h",
    )
    run(
        db,
        "INSERT INTO bank_charges (key, amount_cents, approved) "
        "SELECT id, 2, true FROM orders WHERE total_cents = 1",
    )
    for _ in range(30):
        client.app.state.checkout.recover(older_than_seconds=0)
    assert seat_status(client, 1) == "taken"


@pytest.mark.parametrize("seed", range(4))
def test_random_chaos_never_breaks_a_promise(client, db, new_fan, seed):
    """Sixteen people tap everything in a random order while holds and turns run out."""
    run(db, "UPDATE events SET room = 10, on_sale_at = clock_timestamp()")
    run(
        db,
        "INSERT INTO seats (event_id, area, row_name, number, price_cents) "
        "SELECT 'show', 'floor', 'B', n, 12000 FROM generate_series(1, 30) n",
    )
    fans = [new_fan().join() for _ in range(16)]
    # Seats are locked in id order here too, or this pretend clock would cause its own deadlocks.
    time_runs_out = (
        "UPDATE seats SET held_until = now() WHERE id IN (SELECT id FROM seats "
        "WHERE status = 'held' AND random() < 0.2 ORDER BY id FOR UPDATE)",
        "UPDATE line_places SET turn_until = now() WHERE turn_until > now() AND random() < 0.1",
    )
    actions = {"check": 4, "join": 2, "hold": 5, "pay": 7, "drop": 1, "me": 1, "time": 1}

    def tap(i):
        dice, fan, holds, codes = random.Random(f"{seed}-{i}"), fans[i], [], []  # noqa: S311
        for step, what in enumerate(dice.choices([*actions], [*actions.values()], k=40)):
            if what == "check":
                r = fan.post("/api/events/show/line/check")
            elif what == "join":
                r = fan.post("/api/events/show/line")
            elif what == "hold":
                r = fan.hold(*dice.sample(range(1, 41), dice.randint(1, 4)))
                holds += [r.json()] if r.status_code == 201 else []
            elif what == "me":
                r = fan.get("/api/me")
            elif what == "time":
                run(db, dice.choice(time_runs_out))
                continue
            elif not holds:
                continue
            elif what == "pay":  # usually the newest hold, sometimes one that is long gone
                hold = holds[-1] if dice.random() < 0.8 else dice.choice(holds)
                card = dice.choice(["works", "works", "declined", "lost-reply"])
                r = fan.pay(hold, key=f"key-number-{step % 5}", card=card)
            else:
                r = fan.release(holds[-1])
            codes.append(r.status_code)
        return codes

    codes = {c for codes in together(16, tap) for c in codes}
    assert max(codes) < 500, codes
    client.app.state.checkout.recover(older_than_seconds=0)
    assert {name: scalar(db, sql) for name, sql in MUST_BE_ZERO.items()} == dict.fromkeys(
        MUST_BE_ZERO, 0
    )
    assert scalar(db, "SELECT count(*) FROM tickets") >= 5
