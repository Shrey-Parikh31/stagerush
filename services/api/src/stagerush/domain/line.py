"""The rules of the waiting line. Only shows with a `room` limit have one."""

from dataclasses import dataclass
from typing import Literal

TURN_SECONDS = 300
# A fan not heard from for this long is skipped, not removed: they keep their place.
# Chrome runs a tab hidden for 5 minutes only once a minute, so this must stay above 60.
AWAY_SECONDS = 90


@dataclass(frozen=True)
class LineStatus:
    state: Literal["soon", "waiting", "in", "over", "sold_out"]
    seconds: int | None = None  # until it opens, or until the turn ends
    ahead: int | None = None
    seats_left: int | None = None
    can_buy: int | None = None  # tickets this fan may still buy for this show
