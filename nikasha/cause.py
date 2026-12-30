"""What changed? Name a cause only if it explains the replies.

The alarm says "not the promised model". Naming a cause is a separate, weaker
claim, so it uses only replies seen *after* the alarm and has to pass a fit
check: replies from a suspect should be about as likely under that suspect as
its own output usually is. If not, the answer is "changed, cause unknown".
"""

from __future__ import annotations

import math
from collections.abc import Mapping, Sequence
from dataclasses import dataclass

import numpy as np

FIRST_LOOK = 60
FINAL_LOOK = 200
FIT_LIMIT = 3.0
SHARE_GRID = np.linspace(0.02, 1.0, 50)
MOSTLY = 0.8


@dataclass(frozen=True)
class Cause:
    status: str  # "collecting" | "early" | "final"
    seen: int
    suspect: str | None = None  # None means the cause is unknown
    share: float | None = None
    fit: float | None = None

    def as_dict(self) -> dict:
        return {
            "status": self.status,
            "seen": self.seen,
            "needed": FINAL_LOOK,
            "suspect": self.suspect,
            "share": None if self.share is None else round(self.share, 2),
            "fit": None if self.fit is None else round(self.fit, 2),
        }


class CauseFinder:
    def __init__(self, reference: str, suspects: Sequence[str]) -> None:
        self.reference = reference
        self.suspects = tuple(suspects)
        self._gap: list[list[float]] = []
        self._surprise = np.zeros(len(self.suspects))
        self._variance = np.zeros(len(self.suspects))
        self.result = Cause("collecting", 0)

    def update(
        self,
        scores: Mapping[str, float],
        expected: Mapping[str, float],
        variance: Mapping[str, float],
    ) -> Cause:
        if self.result.status == "final":
            return self.result
        ref = scores[self.reference]
        self._gap.append([scores[s] - ref for s in self.suspects])
        self._surprise += [scores[s] - expected[s] for s in self.suspects]
        self._variance += [variance[s] for s in self.suspects]
        n = len(self._gap)
        if n < FIRST_LOOK:
            self.result = Cause("collecting", n)
        elif n == FIRST_LOOK or n % 20 == 0:
            self.result = self._judge("final" if n >= FINAL_LOOK else "early", n)
        return self.result

    def _judge(self, status: str, n: int) -> Cause:
        gap = np.array(self._gap)  # replies x suspects
        with np.errstate(divide="ignore"):
            keep = np.log1p(-SHARE_GRID)[:, None, None]
            swap = np.log(SHARE_GRID)[:, None, None]
        likelihood = np.logaddexp(keep, swap + gap[None]).sum(1)  # share x suspect
        i, k = np.unravel_index(int(likelihood.argmax()), likelihood.shape)
        share = float(SHARE_GRID[i])
        fit = float(self._surprise[k] / math.sqrt(max(self._variance[k], 1e-12)))
        named = share >= MOSTLY and abs(fit) < FIT_LIMIT
        return Cause(status, n, self.suspects[k] if named else None, share, fit)
