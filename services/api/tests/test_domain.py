import pytest
from hypothesis import given
from hypothesis import strategies as st

from stagerush.domain.line import AWAY_SECONDS, ask_before_opening, ask_while_waiting
from stagerush.domain.orders import IllegalMove, OrderStatus, move
from stagerush.domain.pricing import Money, UnknownCode, quote


def test_both_discounts_stack():
    q = quote(Money(12000), "COMET10", gold=True)
    assert (q.discount, q.total) == (Money(1700), Money(10300))


def test_unknown_code_is_refused():
    with pytest.raises(UnknownCode):
        quote(Money(12000), "FREE", gold=False)


@pytest.mark.parametrize("bad", [-1, 1.5, True])
def test_money_is_whole_cents_and_never_negative(bad):
    with pytest.raises(ValueError):
        Money(bad)


@given(st.integers(0, 10**9), st.sampled_from([None, "COMET10"]), st.booleans())
def test_discounts_always_add_up(cents, code, gold):
    q = quote(Money(cents), code, gold)
    assert q.total + q.discount == q.subtotal
    assert q.total <= q.subtotal


@given(st.sampled_from(OrderStatus), st.sampled_from(OrderStatus))
def test_only_a_pending_order_can_change(start, end):
    if start is OrderStatus.PENDING and end is not OrderStatus.PENDING:
        assert move(start, end) is end
    else:
        with pytest.raises(IllegalMove):
            move(start, end)


@pytest.mark.parametrize(
    ("ahead", "seconds"),
    [(0, 2), (1, 2), (40, 2), (79, 3), (80, 4), (399, 19), (400, 20), (20_000_000, 20)],
)
def test_people_far_back_ask_less_often(ahead, seconds):
    assert ask_while_waiting(ahead, room=40) == seconds


@given(st.integers(0, 10**7), st.floats(0, 1))
def test_waiting_for_the_opening_never_looks_like_leaving_or_asks_too_early(opens, lot):
    wait = ask_before_opening(opens, lot)
    assert 0 <= wait < AWAY_SECONDS / 2  # one lost answer is not enough to be skipped
    assert wait >= min(opens, 20)


def test_pages_do_not_all_ask_in_the_second_the_sale_opens():
    assert {ask_before_opening(5, n / 10) for n in range(11)} == {float(n) for n in range(5, 16)}
