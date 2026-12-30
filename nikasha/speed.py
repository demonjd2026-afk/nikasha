"""Has the service become slower?

Each reply's speed is ranked against earlier speeds at the same time of day
(a conformal p-value, so no bell curve is assumed). Small ranks feed a
Shiryaev-Roberts detector, which is built to notice a change that starts at an
unknown moment. At the default limit, an honest and stable service is expected
to run for at least a million replies before a false alarm.
"""

from __future__ import annotations

import math
from collections.abc import Sequence

import numpy as np

POWERS = np.linspace(0.1, 0.9, 9)
LIMIT = 1e6


class SpeedWatch:
    def __init__(self, baseline: Sequence[Sequence[float]], seed: int = 0) -> None:
        """``baseline[slot]`` holds past speeds (tokens per second) for that time of day."""
        self._slots = [np.sort(np.asarray(b, dtype=float)) for b in baseline]
        if not self._slots or min(len(s) for s in self._slots) < 20:
            raise ValueError("each time slot needs at least 20 past speeds")
        self._rng = np.random.default_rng(seed)
        self._state = np.full(len(POWERS), -np.inf)
        self.log10_level = 0.0
        self.peak = 0.0

    @property
    def slots(self) -> int:
        return len(self._slots)

    def typical(self, slot: int) -> float:
        return float(np.median(self._slots[slot % self.slots]))

    def update(self, speed: float, slot: int) -> float:
        past = self._slots[slot % self.slots]
        below = np.searchsorted(past, speed, side="left")
        ties = np.searchsorted(past, speed, side="right") - below
        rank = (below + self._rng.random() * (ties + 1)) / (len(past) + 1)
        rank = max(rank, 1e-12)
        bet = np.log(POWERS) + (POWERS - 1) * math.log(rank)
        self._state = np.logaddexp(0.0, self._state) + bet
        total = float(np.logaddexp.reduce(self._state)) - math.log(len(POWERS))
        self.log10_level = total / math.log(10)
        self.peak = max(self.peak, self.log10_level)
        return self.log10_level

    @property
    def alarm(self) -> bool:
        return self.peak >= math.log10(LIMIT)
