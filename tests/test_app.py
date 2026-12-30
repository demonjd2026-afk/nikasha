import copy
import json

import httpx
import pytest
from fastapi.testclient import TestClient

from nikasha.gateway import Gateway, why_not_scored
from nikasha.ledger import Signer, commitment
from nikasha.monitor import Bank, Monitor, Scores
from nikasha.pack import verify
from nikasha.server import create_app
from nikasha.settings import Settings


@pytest.fixture(scope="module")
def client():
    with TestClient(create_app(Settings())) as c:
        yield c


def run(client, key, replies, **options):
    out = None
    while replies > 0:
        r = client.post(
            f"/api/sessions/{key}/advance", json={"replies": min(50, replies), **options}
        )
        assert r.status_code == 200, r.text
        out, replies = r.json(), replies - 50
    return out["state"]


def test_swap_pack_and_tampering(client):
    key = client.post("/api/sessions", json={}).json()["id"]
    assert run(client, key, 100)["alarm_at"] is None
    state = run(client, key, 250, served="int4")
    assert 100 < state["alarm_at"] <= 110
    assert state["cause"]["suspect"] == "int4"

    good = client.get(f"/api/sessions/{key}/pack").json()
    assert verify(good)["ok"]

    def failed(change):
        bad = copy.deepcopy(good)
        change(bad)
        result = verify(bad)
        assert not result["ok"]
        return {c["check"] for c in result["checks"] if not c["ok"]}

    assert "log" in failed(lambda p: p["receipts"][7].update(reply="00" * 32))
    assert "log" in failed(lambda p: p["receipts"].pop())
    assert "verdict" in failed(lambda p: p["verdict"].update(alarm_at=None))
    assert "signatures" in failed(lambda p: p["keys"].update(buyer=Signer().public))
    assert "signatures" in failed(lambda p: p["checkpoints"][0]["head"].update(at=1))
    assert "log" in failed(lambda p: p.update(checkpoints=[]))
    assert "readable" in failed(lambda p: p.pop("bank"))


def test_sealed_draw_is_fixed_before_it_starts(client):
    start = client.post("/api/sessions", json={"sealed": True}).json()
    run(client, start["id"], 20)
    answer = client.post(f"/api/sessions/{start['id']}/reveal").json()
    assert commitment(answer["salt"], answer["served"]) == start["seal"]
    again = client.post(f"/api/sessions/{start['id']}/advance", json={"replies": 1})
    assert again.status_code == 409


def test_bad_input_is_refused(client):
    key = client.post("/api/sessions", json={}).json()["id"]
    url = f"/api/sessions/{key}/advance"
    assert client.post(url, json={"served": "nope"}).status_code == 422
    assert client.post(url, json={"replies": 9999}).status_code == 422
    assert client.get("/api/sessions/unknown/pack").status_code == 404
    assert client.get("/api/live").status_code == 404
    assert client.post("/api/sessions", content=b"x" * 2_100_000).status_code == 413
    assert "default-src 'self'" in client.get("/api/health").headers["content-security-policy"]


def test_files_outside_the_site_stay_private(client, tmp_path):
    site = tmp_path / "site"
    site.mkdir()
    (site / "index.html").write_text("home")
    (tmp_path / "secret.txt").write_text("secret")
    with TestClient(create_app(Settings(web=str(site)))) as c:
        for path in ("/..%2fsecret.txt", "/%2e%2e/secret.txt", "/../secret.txt"):
            assert "secret" not in c.get(path).text


def test_rate_limit():
    with TestClient(create_app(Settings(requests_per_minute=3))) as c:
        codes = [c.get("/api/health").status_code for _ in range(5)]
    assert codes == [200, 200, 200, 429, 429]


BANK = Bank("m", "genuine", (), {"bad": "Bad"})


class FixedScorer:
    def score(self, messages, reply, temperature, finished):
        gap = 1.0 if reply == "bad" else -1.0
        v = {"genuine": -5.0, "bad": -5.0 + gap}
        return Scores.from_floats(v, v, {"genuine": 1.0, "bad": 1.0})


def gateway_app(handler, **extra):
    options = {"upstream": "http://up/v1", "token": "t", "upstream_key": "provider-key", **extra}
    settings = Settings(**options)
    gw = Gateway(
        settings, Monitor("x", BANK, Signer()), FixedScorer(), httpx.MockTransport(handler)
    )
    return create_app(settings, gw), gw


def answer(text="bad"):
    return {
        "id": "1",
        "choices": [{"message": {"content": text}, "finish_reason": "stop"}],
        "usage": {"completion_tokens": 3},
    }


def wait_for(client, count):
    for _ in range(200):
        r = client.get("/api/live", headers=AUTH).json()
        if r["state"]["replies"] >= count:
            return r["state"]
    raise AssertionError("the gateway did not finish")


AUTH = {"authorization": "Bearer t"}
ASK = {"messages": [{"role": "user", "content": "private question"}]}


def test_gateway_passes_on_scores_and_keeps_secrets():
    seen = []

    def upstream(request):
        seen.append(request)
        return httpx.Response(200, json=answer())

    app, _ = gateway_app(upstream)
    with TestClient(app) as c:
        assert c.post("/v1/chat/completions", json=ASK).status_code == 401
        for _ in range(20):
            r = c.post("/v1/chat/completions", json=ASK, headers=AUTH)
            assert r.json() == answer()
        state = wait_for(c, 20)
        assert state["alarm_at"] is not None
        pack = c.get("/api/live/pack", headers=AUTH).json()
    sent = json.loads(seen[0].content)
    assert (sent["model"], sent["temperature"], sent["top_p"]) == ("m", 1.0, 1)
    assert seen[0].headers["authorization"] == "Bearer provider-key"
    assert verify(pack)["ok"]
    text = json.dumps(pack)
    assert "private question" not in text and "provider-key" not in text


def test_gateway_streams_and_logs_what_it_cannot_score():
    events = [
        {"id": "1", "choices": [{"delta": {"content": "ba"}}]},
        {"id": "1", "choices": [{"delta": {"content": "d"}, "finish_reason": "stop"}]},
    ]
    body = "".join(f"data: {json.dumps(e)}\n\n" for e in events) + "data: [DONE]\n\n"

    def upstream(request):
        return httpx.Response(200, text=body, headers={"content-type": "text/event-stream"})

    app, gw = gateway_app(upstream)
    with TestClient(app) as c:
        r = c.post("/v1/chat/completions", json={**ASK, "stream": True}, headers=AUTH)
        assert r.text == body
        c.post("/v1/chat/completions", json={**ASK, "stream": True, "temperature": 0}, headers=AUTH)
        assert wait_for(c, 2)["scored"] == 1
    assert gw.monitor.ledger.entries[1]["skipped"] == "temperature is 0"


def test_gateway_survives_a_bad_provider():
    app, _ = gateway_app(lambda r: httpx.Response(200, text="<html>"))
    with TestClient(app) as c:
        assert c.post("/v1/chat/completions", json=ASK, headers=AUTH).status_code == 502
        wrong = {**ASK, "model": "other"}
        assert c.post("/v1/chat/completions", json=wrong, headers=AUTH).status_code == 400


def test_only_plain_sampling_is_scored():
    base = {"messages": [{"role": "user", "content": "hi"}], "temperature": 1}
    assert why_not_scored(base) is None
    for extra in ({"temperature": 0}, {"top_p": 0.9}, {"tools": [1]}, {"n": 2}, {"stop": "x"}):
        assert why_not_scored({**base, **extra})


def test_gateway_needs_a_token(monkeypatch):
    monkeypatch.setenv("NIKASHA_UPSTREAM", "http://up/v1")
    monkeypatch.delenv("NIKASHA_TOKEN", raising=False)
    with pytest.raises(ValueError, match="NIKASHA_TOKEN"):
        Settings.from_env()
