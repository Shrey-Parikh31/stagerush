from dataclasses import dataclass

FAN_CODES = {"COMET10": 10}  # percent off


class UnknownCode(Exception):
    pass


@dataclass(frozen=True, order=True)
class Money:
    cents: int  # hundredths: paise for rupees

    def __post_init__(self) -> None:
        if type(self.cents) is not int or self.cents < 0:
            raise ValueError("money is a whole number of cents, zero or more")

    def __add__(self, other: "Money") -> "Money":
        return Money(self.cents + other.cents)

    def __sub__(self, other: "Money") -> "Money":
        return Money(self.cents - other.cents)


GOLD_CARD_OFF = Money(5000)


@dataclass(frozen=True)
class Quote:
    subtotal: Money
    discount: Money
    total: Money


def quote(subtotal: Money, code: str | None, gold: bool) -> Quote:
    """The code's percentage comes off first, then the card's fixed amount, once per order."""
    percent = 0
    if code is not None:
        if code not in FAN_CODES:
            raise UnknownCode(code)
        percent = FAN_CODES[code]
    discount = Money((subtotal.cents * percent + 50) // 100)
    if gold:
        discount = min(discount + GOLD_CARD_OFF, subtotal)
    return Quote(subtotal, discount, subtotal - discount)
