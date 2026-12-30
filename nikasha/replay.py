"""Try-it-yourself sessions built from the lab recording.

The visitor (or a sealed random draw) decides what the provider secretly serves
and may change it at any reply. Evidence, cause, log and signatures run through
exactly the same code as live traffic. Reply speeds are simulated.
"""

from __future__ import annotations

import hashlib
import secrets
import threading
import time
from collections import OrderedDict

import numpy as np

from .ledger import Signer, commitment
from .monitor import CHECKPOINT_EVERY, Monitor, Reply, Scores
from .recording import Recording
from .speed import SpeedWatch

SLOTS = 24
MAX_REPLIES = 1500
MAX_SESSIONS = 60  # about 250 MB if every session is full
IDLE_SECONDS = 1800

CHOICES: dict[str, str] = {
    "genuine": "The promised model",
    "int8": "8-bit compressed copy",
    "int4": "4-bit compressed copy",
    "older": "Older, cheaper model",
    "prune": "Copy with 20% of weights removed",
    "hidden prompt": "Promised model with hidden instructions",
    "temp 0.8": "Promised model, randomness turned down",
}
SEALED = ("genuine", "genuine", "int8", "int4", "older", "prune", "hidden prompt")


def _speeds(rng: np.random.Generator, slot: np.ndarray, slow: float) -> np.ndarray:
    daily = 1 + 0.25 * np.sin(2 * np.pi * slot / SLOTS)
    return 60 * daily * np.exp(0.27 * rng.standard_t(5, slot.shape)) * (1 - slow)


class Session:
    def __init__(self, rec: Recording, sealed: bool = False, seed: int | None = None) -> None:
        self.id = secrets.token_urlsafe(12)
        self.lock = threading.Lock()
        self.touched = time.monotonic()
        self.rec = rec
        self._rng = np.random.default_rng(seed)
        self.provider = Signer()
        slots = np.repeat(np.arange(SLOTS)[:, None], 80, axis=1)
        baseline = _speeds(self._rng, slots, 0.0)
        self.monitor = Monitor(
            f"replay-{self.id}",
            rec.bank,
            Signer(),
            SpeedWatch(baseline, int(self._rng.integers(2**31))),
        )
        self.monitor.keys["provider"] = self.provider.public
        self.served, self.share, self.slow = "genuine", 1.0, 0.0
        self.seal: str | None = None
        self._salt = ""
        self._secret = ""
        self.revealed = False
        if sealed:
            self._secret = SEALED[int(self._rng.integers(len(SEALED)))]
            self._salt = secrets.token_hex(16)
            self.seal = commitment(self._salt, self._secret)

    def advance(self, n: int, served: str, share: float, slow: float) -> list[dict]:
        if served not in CHOICES:
            raise ValueError("unknown choice")
        if self.seal:
            served, share, slow = self._secret, 1.0, 0.0
        self.served, self.share, self.slow = served, share, slow
        n = min(n, MAX_REPLIES - len(self.monitor.ledger))
        rec, rng, out = self.rec, self._rng, []
        who_cheat = rec.served.index(served)
        for _ in range(max(n, 0)):
            q = int(rng.integers(rec.questions))
            r = int(rng.integers(rec.repeats))
            who = who_cheat if rng.random() < share else 0
            slot = len(self.monitor.ledger) % SLOTS
            rate = float(_speeds(rng, np.array(slot), slow))
            scores = Scores.from_floats(
                dict(zip(rec.versions, rec.logp[q, who, :, r], strict=True)),
                rec.expected_of(q),
                rec.variance_of(q),
            )
            tag = secrets.token_bytes(16)
            point = self.monitor.observe(
                Reply(
                    request=hashlib.sha256(tag + b"request %d" % q).hexdigest(),
                    reply=hashlib.sha256(tag + b"reply %d" % r).hexdigest(),
                    tokens=rec.tokens,
                    millis=max(1, round(rec.tokens * 1000 / rate)),
                    scores=scores,
                    slot=slot,
                )
            )
            out.append({**point, "language": rec.language[q]})
            if len(self.monitor.ledger) % CHECKPOINT_EVERY == 0:
                self.sign()
        return out

    def sign(self) -> None:
        ledger = self.monitor.ledger
        if ledger.checkpoints and ledger.checkpoints[-1]["head"]["size"] == len(ledger):
            return
        if len(ledger):
            head = ledger.head(int(time.time() * 1000))
            buyer, provider = self.monitor.buyer, self.provider
            ledger.checkpoint(head, {"buyer": buyer.sign(head), "provider": provider.sign(head)})

    def reveal(self) -> dict | None:
        if not self.seal:
            return None
        self.revealed = True
        return {
            "served": self._secret,
            "label": CHOICES[self._secret],
            "salt": self._salt,
            "seal": self.seal,
        }

    def state(self) -> dict:
        full = len(self.monitor.ledger) >= MAX_REPLIES
        return {"id": self.id, "seal": self.seal, "full": full, **self.monitor.summary()}


class Sessions:
    """A bounded, self-cleaning store, so visitors cannot use up the memory."""

    def __init__(self, rec: Recording) -> None:
        self.rec = rec
        self._items: OrderedDict[str, Session] = OrderedDict()
        self._lock = threading.Lock()

    def create(self, sealed: bool) -> Session:
        s = Session(self.rec, sealed)
        now = time.monotonic()
        with self._lock:
            for key in [k for k, v in self._items.items() if now - v.touched > IDLE_SECONDS]:
                del self._items[key]
            while len(self._items) >= MAX_SESSIONS:
                self._items.popitem(last=False)
            self._items[s.id] = s
        return s

    def get(self, key: str) -> Session | None:
        with self._lock:
            s = self._items.get(key)
            if s:
                s.touched = time.monotonic()
                self._items.move_to_end(key)
            return s
