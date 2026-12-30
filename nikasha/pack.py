"""Evidence packs: everything another person needs to check a verdict alone.

``verify`` trusts nothing in the pack except the public keys the reader chooses
to trust. It rebuilds the log, checks the signatures and works the odds out
again from the scores.
"""

from __future__ import annotations

from .evidence import Evidence
from .ledger import leaf_hash, merkle_root, signature_ok
from .monitor import MICRO, Bank, Monitor

FORMAT = "nikasha-pack/1"
ODDS_TOLERANCE = 0.01


def build(monitor: Monitor, note: str) -> dict:
    s = monitor.summary()
    return {
        "format": FORMAT,
        "note": note,
        "bank": monitor.bank.as_dict(),
        "keys": dict(monitor.keys),
        "receipts": monitor.ledger.entries,
        "checkpoints": monitor.ledger.checkpoints,
        "verdict": {k: s[k] for k in ("replies", "scored", "odds", "alarm_at", "cause", "speed")},
    }


def _check(name: str, ok: bool, detail: str) -> dict:
    return {"check": name, "ok": bool(ok), "detail": detail}


def verify(pack: dict) -> dict:
    checks: list[dict] = []
    try:
        if pack["format"] != FORMAT:
            raise ValueError("unknown pack format")
        receipts, points = pack["receipts"], pack["checkpoints"]
        leaves = [leaf_hash(r) for r in receipts]
        order = all(r["seq"] == i for i, r in enumerate(receipts))
        checks.append(_check("order", order, f"{len(receipts)} receipts in order"))

        bad = [
            p["head"]["size"]
            for p in points
            if not 0 < p["head"]["size"] <= len(leaves)
            or merkle_root(leaves[: p["head"]["size"]]).hex() != p["head"]["root"]
        ]
        covered = max((p["head"]["size"] for p in points), default=0)
        whole = not bad and covered == len(leaves) and covered > 0
        detail = (
            f"all {len(leaves)} receipts match {len(points)} checkpoints"
            if whole
            else f"a receipt was changed before checkpoint {bad[0]}"
            if bad
            else f"only {covered} of {len(leaves)} receipts are covered by a checkpoint"
        )
        checks.append(_check("log", whole, detail))

        signed = bool(points) and all(
            "buyer" in p["signatures"]
            and all(
                who in pack["keys"] and signature_ok(pack["keys"][who], p["head"], sig)
                for who, sig in p["signatures"].items()
            )
            for p in points
        )
        who = sorted(points[-1]["signatures"]) if points else []
        checks.append(
            _check(
                "signatures",
                signed,
                f"signed by {' and '.join(who)}" if signed else "a signature does not match",
            )
        )

        b = pack["bank"]
        bank = Bank(b["promised"], b["reference"], tuple(b["allowed"]), b["suspects"], b["title"])
        ev = Evidence(bank.reference, bank.allowed, tuple(bank.suspects))
        alarm_at = None
        for r in receipts:
            if r["scores"]:
                ev.update({k: v / MICRO for k, v in r["scores"]["logp"].items()})
                if alarm_at is None and ev.alarm:
                    alarm_at = r["seq"] + 1
        said = pack["verdict"]
        same = abs(ev.log10_odds - said["odds"]) <= ODDS_TOLERANCE and alarm_at == said["alarm_at"]
        checks.append(
            _check(
                "verdict",
                same,
                "odds worked out again from the scores, same answer"
                if same
                else "the stated verdict does not follow from the scores",
            )
        )
    except (KeyError, TypeError, ValueError, AttributeError, IndexError) as error:
        checks.append(_check("readable", False, f"the pack is damaged ({type(error).__name__})"))
    return {"ok": bool(checks) and all(c["ok"] for c in checks), "checks": checks}
