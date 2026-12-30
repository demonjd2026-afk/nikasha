"""Measure the detector on the lab recording: python -m nikasha.bench

Every run replays random recorded replies through the same arithmetic as
``Evidence`` (vectorised here; ``tests/test_core.py`` checks they agree).
"""

from __future__ import annotations

import argparse
import json
import math
from collections import Counter

import numpy as np

from .cause import FINAL_LOOK, CauseFinder
from .evidence import CHANGE_SCALE, SHARES, START_STAKE
from .recording import Recording, load

LN10 = math.log(10)


def odds_paths(logp: np.ndarray, rec: Recording) -> np.ndarray:
    """``logp`` is runs x replies x versions. Returns log10 odds, runs x replies."""
    v = rec.index
    bank = rec.bank
    ref = logp[:, :, v[bank.reference]]
    allowed = logp[:, :, [v[a] for a in (bank.reference, *bank.allowed)]]
    suspect = logp[:, :, [v[s] for s in bank.suspects]]
    with np.errstate(divide="ignore"):
        share, rest = np.log(np.array(SHARES)), np.log1p(-np.array(SHARES))
    runs, total, _ = logp.shape
    bets = np.full((runs, suspect.shape[2], len(SHARES)), -np.inf)
    ref_sum, allowed_sum = np.zeros(runs), np.zeros((runs, allowed.shape[2]))
    out, c = np.empty((runs, total)), CHANGE_SCALE
    for t in range(total):
        n = t + 1
        stake = START_STAKE if n == 1 else (1 - START_STAKE) * c / ((n - 2 + c) * (n - 1 + c))
        step = np.logaddexp(rest + ref[:, t, None, None], share + suspect[:, t, :, None])
        bets = np.logaddexp(bets, math.log(stake) + ref_sum[:, None, None]) + step
        ref_sum += ref[:, t]
        allowed_sum += allowed[:, t]
        waiting = math.log((1 - START_STAKE) * c / (n - 1 + c)) + ref_sum
        total_bet = np.logaddexp.reduce(bets.reshape(runs, -1), axis=1) - math.log(bets[0].size)
        out[:, t] = (np.logaddexp(total_bet, waiting) - allowed_sum.max(1)) / LN10
    return out


def draw(rec: Recording, served: str, share: float, start: int, shape: tuple, rng) -> tuple:
    q = rng.integers(0, rec.questions, shape)
    r = rng.integers(0, rec.repeats, shape)
    cheat = (rng.random(shape) < share) & (np.arange(shape[1]) >= start)
    who = np.where(cheat, rec.served.index(served), 0)
    return q, rec.logp[q, who, :, r]


def simple_check(logp: np.ndarray, rec: Recording) -> np.ndarray:
    """The obvious alternative: a z-test on the average score, repeated every reply."""
    honest = -rec.logp[:, 0, rec.index[rec.bank.reference]]
    total = np.cumsum(-logp[:, :, rec.index[rec.bank.reference]] - honest.mean(), axis=1)
    z = total / (honest.std() * np.sqrt(np.arange(1, logp.shape[1] + 1)))
    return np.abs(z[:, 9:]) > 3.29


def measure(rec, served, share=1.0, start=0, runs=300, replies=1500, seed=11) -> dict:
    rng = np.random.default_rng(seed)
    q, logp = draw(rec, served, share, start, (runs, replies + FINAL_LOOK), rng)
    hit = odds_paths(logp[:, :replies], rec) >= 3
    caught = hit.any(1)
    first = np.where(caught, hit.argmax(1) + 1, np.inf)
    early = caught & (first <= start)
    names: Counter = Counter()
    if served not in ("genuine", "bf16"):
        for i in np.flatnonzero(caught & ~early):
            finder = CauseFinder(rec.bank.reference, tuple(rec.bank.suspects))
            for t in range(int(first[i]), int(first[i]) + FINAL_LOOK):
                row = dict(zip(rec.versions, logp[i, t], strict=True))
                finder.update(row, rec.expected_of(q[i, t]), rec.variance_of(q[i, t]))
            names[finder.result.suspect or "unknown"] += 1
    middle = float(np.median(first - start))
    said = sum(names.values())
    simple = simple_check(logp[:, :replies], rec) if not start else None
    return {
        "served": served,
        "share": share,
        "start": start,
        "runs": runs,
        "caught": round(float((caught & ~early).mean()), 4),
        "false_alarms": round(float((early if start else caught).mean()), 4)
        if start or served in ("genuine", "bf16")
        else None,
        "simple_check": None if simple is None else round(float(simple.any(1).mean()), 4),
        "typical_replies": middle if math.isfinite(middle) else None,
        "named": {k: round(n / said, 2) for k, n in names.most_common()},
    }


def main() -> None:
    p = argparse.ArgumentParser()
    p.add_argument("--recording", default=None)
    p.add_argument("--json", default=None)
    p.add_argument("--runs", type=int, default=300)
    a = p.parse_args()
    rec = load(a.recording)
    rows = []
    plan = [("genuine", 1.0, 0), ("bf16", 1.0, 0)]
    plan += [(s, 1.0, 0) for s in rec.served[2:]]
    plan += [(s, 0.1, 0) for s in ("int8", "int4", "older")]
    plan += [(s, 1.0, 500) for s in ("int8", "int4", "older")]
    for served, share, start in plan:
        runs = 2000 if served in ("genuine", "bf16") else a.runs
        rows.append(measure(rec, served, share, start, runs))
        print(json.dumps(rows[-1]), flush=True)
    if a.json:
        with open(a.json, "w") as f:
            json.dump(
                {"questions": rec.questions, "replies_per_run": 1500, "rows": rows}, f, indent=1
            )


if __name__ == "__main__":
    main()
