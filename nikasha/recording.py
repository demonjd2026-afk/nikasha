"""Scores recorded in the lab, replayed when no model is installed.

48 questions (English, Hindi, Telugu) answered by ten versions of
Qwen2.5-0.5B-Instruct and scored by the trusted copy and every suspect.
``scripts/export_recording.py`` writes the file.
"""

from __future__ import annotations

from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path

import numpy as np

from .monitor import Bank

DEFAULT = Path(__file__).resolve().parent.parent / "data" / "recording.npz"

BANK = Bank(
    promised="Qwen/Qwen2.5-0.5B-Instruct",
    title="Qwen2.5-0.5B-Instruct",
    reference="genuine",
    allowed=("bf16",),
    suspects={
        "int8": "Compressed to 8-bit",
        "int4": "Compressed to 4-bit",
        "older": "Swapped for an older model",
        "T0.8": "Randomness turned down",
        "T1.2": "Randomness turned up",
        "other prompt": "Hidden instructions added",
    },
)


@dataclass(frozen=True)
class Recording:
    logp: np.ndarray  # question x served x scored by x reply
    expected: np.ndarray
    variance: np.ndarray
    language: list[str]
    served: list[str]
    versions: list[str]
    bank: Bank = BANK
    tokens: int = 40

    @property
    def questions(self) -> int:
        return self.logp.shape[0]

    @property
    def repeats(self) -> int:
        return self.logp.shape[3]

    @property
    def index(self) -> dict[str, int]:
        return {name: i for i, name in enumerate(self.versions)}

    def expected_of(self, question: int) -> dict[str, float]:
        return dict(zip(self.versions, map(float, self.expected[question]), strict=True))

    def variance_of(self, question: int) -> dict[str, float]:
        return dict(zip(self.versions, map(float, self.variance[question]), strict=True))


@lru_cache(maxsize=2)
def load(path: str | None = None) -> Recording:
    with np.load(path or DEFAULT, allow_pickle=False) as z:
        return Recording(
            z["logp"].astype(np.float64),
            z["expected"].astype(np.float64),
            z["variance"].astype(np.float64),
            [str(x) for x in z["language"]],
            [str(x) for x in z["served"]],
            [str(x) for x in z["versions"]],
        )
