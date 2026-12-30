"""Write the pack that the browser tests check. usage: python scripts/make_fixture.py"""

import json
from pathlib import Path

from nikasha import pack, recording
from nikasha.replay import Session

s = Session(recording.load(), seed=7)
s.advance(40, "genuine", 1.0, 0.0)
s.advance(80, "int4", 1.0, 0.0)
s.sign()
Path("tests/fixtures/pack.json").write_text(json.dumps(pack.build(s.monitor, "test fixture")))
