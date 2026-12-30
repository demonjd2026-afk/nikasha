import json
from pathlib import Path


def test_published_results_are_present():
    rows = json.loads(Path("data/results.json").read_text())["rows"]
    honest = [r for r in rows if r["served"] in ("genuine", "bf16")]
    assert honest and all(r["false_alarms"] <= 0.001 for r in honest)
