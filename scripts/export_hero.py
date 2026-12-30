"""Pick the replies used by the stone on the landing page.

usage: python scripts/export_hero.py web/src/data/stone.json

Each bar gets 420 recorded replies in a fixed random order. The seed is chosen
once, before looking at the result, and is not tuned.
"""

import json
import sys
from pathlib import Path

import numpy as np

from nikasha.recording import load

rec, rng = load(), np.random.default_rng(2027)
bars = {}
for served in ("genuine", "int8", "int4", "older"):
    q = rng.integers(0, rec.questions, 420)
    r = rng.integers(0, rec.repeats, 420)
    rows = rec.logp[q, rec.served.index(served), :, r]
    bars[served] = [[round(float(x), 3) for x in row] for row in rows]
out = Path(sys.argv[1])
out.parent.mkdir(parents=True, exist_ok=True)
bank = rec.bank.as_dict()
out.write_text(json.dumps({"versions": rec.versions, "bank": bank, "bars": bars}))
