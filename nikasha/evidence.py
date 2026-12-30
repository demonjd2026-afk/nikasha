"""Evidence that a provider is not serving the promised model.

After every reply we hold one number, the odds against "this is the promised
model". It is an e-process: a bet that starts at 1 and cannot be expected to
grow while the provider is honest. By Ville's inequality the chance that it
*ever* reaches 1,000 under an honest provider is at most 1 in 1,000, no matter
how often we look. That holds when the trusted copy really matches the promised
model, which is why the copy must be checked first.

The bet is spread over
  * which cheat (every suspect in the bank),
  * what share of requests is affected (``SHARES``),
  * when it started (half the stake on "from the first reply", the rest spread
    over every later reply, so a swap in mid-stream is still caught).

The honest side is a set of allowed versions (the promised model and harmless
number formats). The evidence is measured against whichever allowed version
explains the replies best, so an allowed version never counts as cheating.
"""

from __future__ import annotations

import math
from collections.abc import Mapping, Sequence

import numpy as np

SHARES = (0.03, 0.1, 0.3, 1.0)
START_STAKE = 0.5
CHANGE_SCALE = 50.0
ALARM_ODDS = 1000.0
LN10 = math.log(10.0)


class Evidence:
    """Running odds against the promised model. Memory use does not grow."""

    def __init__(self, reference: str, allowed: Sequence[str], suspects: Sequence[str]) -> None:
        if not suspects:
            raise ValueError("at least one suspect is needed")
        self.reference = reference
        self.allowed = tuple(dict.fromkeys((reference, *allowed)))
        self.suspects = tuple(suspects)
        if set(self.allowed) & set(self.suspects):
            raise ValueError("a version cannot be both allowed and a suspect")
        self.count = 0
        self._bets = np.full((len(self.suspects), len(SHARES)), -np.inf)
        self._ref_total = 0.0
        self._allowed_totals = np.zeros(len(self.allowed))
        with np.errstate(divide="ignore"):
            self._log_share = np.log(np.array(SHARES))
            self._log_rest = np.log1p(-np.array(SHARES))
        self._log_bets = math.log(self._bets.size)
        self.log10_odds = 0.0
        self.peak_log10_odds = 0.0

    @staticmethod
    def _stake(j: int) -> float:
        """Share of the stake placed on "the change happened at reply j" (1-based)."""
        if j == 1:
            return START_STAKE
        c = CHANGE_SCALE
        return (1 - START_STAKE) * c / ((j - 2 + c) * (j - 1 + c))

    def update(self, scores: Mapping[str, float]) -> float:
        """Add one reply. ``scores`` maps each version to ln P(reply | version)."""
        ref = float(scores[self.reference])
        allowed = np.array([float(scores[a]) for a in self.allowed])
        suspect = np.array([float(scores[s]) for s in self.suspects])
        if not (np.isfinite(allowed).all() and np.isfinite(suspect).all()):
            raise ValueError("scores must be finite")

        self.count += 1
        fresh = math.log(self._stake(self.count)) + self._ref_total
        step = np.logaddexp(self._log_rest + ref, self._log_share + suspect[:, None])
        self._bets = np.logaddexp(self._bets, fresh) + step
        self._ref_total += ref
        self._allowed_totals += allowed

        c = CHANGE_SCALE
        waiting = math.log((1 - START_STAKE) * c / (self.count - 1 + c)) + self._ref_total
        bets = float(np.logaddexp.reduce(self._bets, axis=None)) - self._log_bets
        self.log10_odds = float((np.logaddexp(bets, waiting) - self._allowed_totals.max()) / LN10)
        self.peak_log10_odds = max(self.peak_log10_odds, self.log10_odds)
        return self.log10_odds

    @property
    def alarm(self) -> bool:
        return self.peak_log10_odds >= math.log10(ALARM_ODDS)
