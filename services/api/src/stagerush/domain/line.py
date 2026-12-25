"""The rules of the waiting line. Only shows with a `room` limit have one."""

from dataclasses import dataclass
from typing import Literal

TURN_SECONDS = 300
# A fan not heard from for this long is skipped, not removed: they keep their place.
# Chrome runs a tab hidden for 5 minutes only once a minute, so this must stay above 60.
AWAY_SECONDS = 90
# How often a waiting page asks. A turn is noticed at most this late, so even the slowest is short.
ASK_SECONDS = 2
SLOWEST_ASK_SECONDS = 20
OPENING_SPREAD_SECONDS = 10


@dataclass(frozen=True)
class LineStatus:
    state: Literal["soon", "waiting", "in", "over", "sold_out"]
    seconds: int | None = None  # until it opens, or until the turn ends
    ahead: int | None = None
    seats_left: int | None = None
    can_buy: int | None = None  # tickets this fan may still buy for this show
    ask_in: float | None = None  # seconds until a waiting page should ask again


def ask_while_waiting(ahead: int, room: int) -> int:
    """Two seconds for each full shop of people ahead: far back, nothing changes quickly."""
    return min(SLOWEST_ASK_SECONDS, max(ASK_SECONDS, ASK_SECONDS * ahead // room))


def ask_before_opening(opens: int, lot: float) -> float:
    """The last question comes just after opening, spread out by `lot` (0 to 1).

    Without the spread, every page would ask in the very same second.
    """
    if opens > SLOWEST_ASK_SECONDS:
        return SLOWEST_ASK_SECONDS
    return round(opens + lot * OPENING_SPREAD_SECONDS, 1)
