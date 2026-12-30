import math

import numpy as np
import pytest
from hypothesis import given, settings
from hypothesis import strategies as st

from nikasha.bench import draw, measure, odds_paths
from nikasha.cause import CauseFinder
from nikasha.evidence import Evidence
from nikasha.ledger import (
    Ledger,
    canonical,
    commitment,
    inclusion_proof,
    leaf_hash,
    merkle_root,
    verify_inclusion,
)
from nikasha.recording import load
from nikasha.speed import SpeedWatch

rec = load()


def rows(served, n, seed=1, share=1.0, start=0):
    q, logp = draw(rec, served, share, start, (1, n), np.random.default_rng(seed))
    return q[0], [dict(zip(rec.versions, r, strict=True)) for r in logp[0]]


def fresh():
    return Evidence(rec.bank.reference, rec.bank.allowed, tuple(rec.bank.suspects))


def test_stream_matches_the_benchmark_arithmetic():
    _, logp = draw(rec, "int8", 0.5, 20, (1, 200), np.random.default_rng(3))
    ev = fresh()
    one_by_one = [ev.update(dict(zip(rec.versions, r, strict=True))) for r in logp[0]]
    np.testing.assert_allclose(one_by_one, odds_paths(logp, rec)[0], atol=1e-9)


def test_evidence_is_a_fair_bet_when_the_model_is_genuine():
    """Exact check on a tiny two-word world: the expected odds never exceed 1."""
    p = {"genuine": [0.7, 0.3], "ok": [0.68, 0.32], "bad": [0.5, 0.5], "worse": [0.2, 0.8]}
    for honest in ("genuine", "ok"):
        for length in (1, 2, 3, 6):
            total = 0.0
            for code in range(2**length):
                ev, chance = Evidence("genuine", ("ok",), ("bad", "worse")), 1.0
                for t in range(length):
                    word = code >> t & 1
                    chance *= p[honest][word]
                    ev.update({k: math.log(v[word]) for k, v in p.items()})
                total += chance * 10**ev.log10_odds
            assert total <= 1 + 1e-9


def test_catches_a_swap_in_mid_stream():
    ev = fresh()
    _, stream = rows("older", 330, start=300)
    for t, row in enumerate(stream):
        ev.update(row)
        if t == 299:
            assert not ev.alarm
    assert ev.alarm


@pytest.mark.parametrize("served", ["genuine", "bf16"])
def test_honest_services_are_left_alone(served):
    assert measure(rec, served, runs=300, replies=600)["false_alarms"] <= 0.01


def test_bad_scores_are_refused():
    row = rows("genuine", 1)[1][0]
    with pytest.raises(ValueError):
        fresh().update({**row, "int8": float("nan")})


@pytest.mark.parametrize(
    ("served", "share", "expected"),
    [("int4", 1.0, "int4"), ("older", 1.0, "older"), ("prune", 1.0, None), ("int4", 0.1, None)],
)
def test_names_a_cause_only_when_it_fits(served, share, expected):
    finder = CauseFinder(rec.bank.reference, tuple(rec.bank.suspects))
    q, stream = rows(served, 200, share=share)
    for i, row in zip(q, stream, strict=True):
        finder.update(row, rec.expected_of(i), rec.variance_of(i))
    assert finder.result.status == "final"
    assert finder.result.suspect == expected


def test_speed_watch_sees_a_slowdown_and_ignores_noise():
    rng = np.random.default_rng(5)
    base = [60 * np.exp(0.3 * rng.standard_normal(200)) for _ in range(4)]
    watch = SpeedWatch(base)
    for t in range(800):
        watch.update(60 * math.exp(0.3 * rng.standard_normal()), t)
    assert not watch.alarm
    for t in range(300):
        watch.update(0.7 * 60 * math.exp(0.3 * rng.standard_normal()), t)
    assert watch.alarm


@given(st.integers(1, 70), st.data())
@settings(max_examples=60, deadline=None)
def test_log_root_and_proofs(size, data):
    ledger = Ledger("t")
    for i in range(size):
        ledger.append({"seq": i})
    leaves = [leaf_hash(e) for e in ledger.entries]
    root = merkle_root(leaves)
    assert ledger.root == root.hex()
    i = data.draw(st.integers(0, size - 1))
    proof = inclusion_proof(leaves, i)
    assert verify_inclusion(leaves[i], i, size, proof, root)
    assert not verify_inclusion(leaf_hash({"seq": "other"}), i, size, proof, root)


def test_receipts_refuse_decimals_and_salts_hide_text():
    with pytest.raises(TypeError):
        canonical({"a": [1.5]})
    assert commitment("00" * 16, "yes") != commitment("01" * 16, "yes")
