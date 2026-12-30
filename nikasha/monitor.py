"""One watched service: evidence, cause, speed and log kept together."""

from __future__ import annotations

import time
from dataclasses import dataclass, field

from .cause import CauseFinder
from .evidence import ALARM_ODDS, Evidence
from .ledger import Ledger, Signer
from .speed import LIMIT, SpeedWatch

MICRO = 1_000_000
CHECKPOINT_EVERY = 25


@dataclass(frozen=True)
class Bank:
    """The promised model, the versions we allow, and the cheats we look for."""

    promised: str
    reference: str
    allowed: tuple[str, ...]
    suspects: dict[str, str]  # version -> plain description
    title: str = ""

    @property
    def versions(self) -> tuple[str, ...]:
        return tuple(dict.fromkeys((self.reference, *self.allowed, *self.suspects)))

    def as_dict(self) -> dict:
        return {
            "promised": self.promised,
            "title": self.title or self.promised,
            "reference": self.reference,
            "allowed": list(self.allowed),
            "suspects": dict(self.suspects),
        }


@dataclass(frozen=True)
class Scores:
    """Whole micro-nats, so the log can be checked in any language."""

    logp: dict[str, int]
    expected: dict[str, int]
    variance: dict[str, int]

    @classmethod
    def from_floats(cls, logp: dict, expected: dict, variance: dict) -> Scores:
        def whole(d: dict) -> dict[str, int]:
            return {k: round(float(v) * MICRO) for k, v in d.items()}

        return cls(whole(logp), whole(expected), whole(variance))


@dataclass(frozen=True)
class Reply:
    request: str  # commitment, never the text
    reply: str  # commitment, never the text
    tokens: int
    millis: int
    scores: Scores | None = None
    skipped: str | None = None  # why this reply could not be scored
    slot: int = 0
    at_ms: int = field(default_factory=lambda: int(time.time() * 1000))


class Monitor:
    def __init__(
        self, log_id: str, bank: Bank, buyer: Signer, speed: SpeedWatch | None = None
    ) -> None:
        self.bank = bank
        self.buyer = buyer
        self.keys: dict[str, str] = {"buyer": buyer.public}
        self.ledger = Ledger(log_id)
        self.evidence = Evidence(bank.reference, bank.allowed, tuple(bank.suspects))
        self.cause = CauseFinder(bank.reference, tuple(bank.suspects))
        self.speed = speed
        self.alarm_at: int | None = None
        self.slow_at: int | None = None
        self.points: list[dict] = []

    def observe(self, r: Reply) -> dict:
        seq = len(self.ledger)
        entry = {
            "seq": seq,
            "at": r.at_ms,
            "model": self.bank.promised,
            "request": r.request,
            "reply": r.reply,
            "tokens": r.tokens,
            "ms": r.millis,
            "slot": r.slot,
            "scores": None,
            "skipped": r.skipped,
        }
        point: dict = {"n": seq + 1, "odds": None, "step": None, "speed": None, "slow": None}
        if r.scores is not None:
            s = r.scores
            entry["scores"] = {"logp": s.logp, "expected": s.expected, "variance": s.variance}
            logp = {k: v / MICRO for k, v in s.logp.items()}
            before = self.evidence.log10_odds
            odds = self.evidence.update(logp)
            point["odds"], point["step"] = round(odds, 4), round(odds - before, 4)
            if self.alarm_at is not None:
                self.cause.update(
                    logp,
                    {k: v / MICRO for k, v in s.expected.items()},
                    {k: v / MICRO for k, v in s.variance.items()},
                )
            elif self.evidence.alarm:
                self.alarm_at = seq + 1
        if self.speed is not None and r.millis > 0 and r.tokens > 0:
            rate = r.tokens * 1000 / r.millis
            level = self.speed.update(rate, r.slot)
            point["speed"], point["slow"] = round(rate, 2), round(level, 4)
            if self.slow_at is None and self.speed.alarm:
                self.slow_at = seq + 1
        self.ledger.append(entry)
        point["leaf"] = self.ledger._leaves[-1].hex()
        self.points.append(point)
        return point

    @property
    def scored(self) -> int:
        return self.evidence.count

    def summary(self) -> dict:
        last = self.ledger.checkpoints[-1] if self.ledger.checkpoints else None
        return {
            "bank": self.bank.as_dict(),
            "replies": len(self.ledger),
            "scored": self.scored,
            "odds": round(self.evidence.log10_odds, 4),
            "alarm_odds": int(ALARM_ODDS),
            "alarm_at": self.alarm_at,
            "cause": self.cause.result.as_dict() if self.alarm_at else None,
            "speed": None
            if self.speed is None
            else {
                "level": round(self.speed.log10_level, 4),
                "limit": int(LIMIT),
                "slow_at": self.slow_at,
            },
            "log": {
                "id": self.ledger.log_id,
                "size": len(self.ledger),
                "root": self.ledger.root,
                "checkpoints": len(self.ledger.checkpoints),
                "signed_by": sorted(last["signatures"]) if last else [],
            },
        }
