import pytest
from hypothesis import given
from hypothesis import strategies as st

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
