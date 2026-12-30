"""Send ordinary questions through the gateway, and swap the model halfway.

usage: NIKASHA_TOKEN=... python scripts/lab_traffic.py --honest 60 --then int4 --cheat 60
"""

import argparse
import json
import os
import time

import httpx

QUESTIONS = [
    "Suggest a quick breakfast with eggs.",
    "Why is the sky blue?",
    "Write a short thank-you note to a teacher.",
    "Give me three tips for a job interview.",
    "What should I pack for a trip to Goa?",
    "Explain compound interest simply.",
    "How do I keep a houseplant alive?",
    "Name some good books for a ten-year-old.",
]

p = argparse.ArgumentParser()
p.add_argument("--gateway", default="http://127.0.0.1:8000")
p.add_argument("--provider", default="http://127.0.0.1:9000")
p.add_argument("--honest", type=int, default=60)
p.add_argument("--then", default="int4")
p.add_argument("--cheat", type=int, default=60)
p.add_argument("--save", default=None, help="write the evidence pack to this file")
a = p.parse_args()

web = httpx.Client(timeout=120, headers={"authorization": f"Bearer {os.environ['NIKASHA_TOKEN']}"})
total = a.honest + a.cheat
for i in range(total):
    if i in (0, a.honest):
        served = "genuine" if i == 0 and a.honest else a.then
        httpx.post(f"{a.provider}/lab/serve/{served}", timeout=30).raise_for_status()
    question = {"role": "user", "content": QUESTIONS[i % len(QUESTIONS)]}
    body = {"messages": [question], "max_tokens": 40}
    web.post(f"{a.gateway}/v1/chat/completions", json=body).raise_for_status()
while True:
    state = web.get(f"{a.gateway}/api/live").json()["state"]
    if state["replies"] + state["missed"] >= total:
        break
    time.sleep(0.5)
print(json.dumps({k: state[k] for k in ("replies", "scored", "missed", "alarm_at", "odds")}))
print(json.dumps({"cause": state["cause"], "cosign_error": state["cosign_error"]}))
if a.save:
    pack = web.get(f"{a.gateway}/api/live/pack").json()
    with open(a.save, "w", encoding="utf-8") as f:
        json.dump(pack, f)
