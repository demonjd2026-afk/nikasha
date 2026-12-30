"""The gateway: passes chat requests on and keeps a copy of each reply.

It speaks the OpenAI chat format, so an app only changes its base URL. The reply
goes back to the app first; scoring happens afterwards in the background, so
Nikasha never alters an answer. The one thing it adds to a request is the
temperature and top-p, when the app leaves them out.
"""

from __future__ import annotations

import asyncio
import json
import logging
import time
from collections.abc import AsyncIterator, Callable
from dataclasses import dataclass
from typing import Any, Protocol

import httpx
from fastapi import HTTPException
from fastapi.responses import JSONResponse, Response, StreamingResponse

from .ledger import commit, signature_ok
from .monitor import CHECKPOINT_EVERY, Monitor, Reply, Scores
from .settings import Settings

log = logging.getLogger("nikasha.gateway")
QUEUE = 1000
MAX_REPLY_CHARS = 200_000


class Scorer(Protocol):
    def score(
        self, messages: list[dict], reply: str, temperature: float, finished: bool
    ) -> Scores | None: ...


@dataclass
class Exchange:
    id: str
    messages: list[dict]
    text: str
    temperature: float
    finished: bool
    tokens: int
    millis: int
    skipped: str | None


def why_not_scored(body: dict) -> str | None:
    """Only plain sampled chat can be scored exactly. Anything else is logged, not judged."""
    if not body.get("temperature"):
        return "temperature is 0"
    if body.get("top_p", 1) != 1 or body.get("top_k", -1) not in (-1, 0, None):
        return "top-p or top-k is set"
    if body.get("n", 1) != 1:
        return "more than one answer was asked for"
    special = ("tools", "functions", "response_format", "logit_bias", "stop", "min_p")
    if any(body.get(k) for k in special):
        return "tools, formats, stop words or biases are used"
    if any(body.get(k) for k in ("frequency_penalty", "presence_penalty")):
        return "a repetition penalty is set"
    if body.get("repetition_penalty", 1) != 1:
        return "a repetition penalty is set"
    if any(not isinstance(m.get("content"), str) for m in body["messages"]):
        return "the request holds more than text"
    return None


def checked(body: Any, promised: str, temperature: float) -> dict:
    if not isinstance(body, dict) or not isinstance(body.get("messages"), list):
        raise HTTPException(400, "send a chat request with a list of messages")
    if not body["messages"] or not all(
        isinstance(m, dict) and isinstance(m.get("role"), str) for m in body["messages"]
    ):
        raise HTTPException(400, "each message needs a role")
    if body.get("model", promised) != promised:
        raise HTTPException(400, f"this gateway watches {promised}")
    out = {**body, "model": promised}
    # Servers fill gaps with their own defaults, so the terms are always spelled out.
    out.setdefault("temperature", temperature)
    out.setdefault("top_p", 1)
    for key in ("temperature", "top_p"):
        if isinstance(out[key], bool) or not isinstance(out[key], int | float):
            raise HTTPException(400, f"{key} must be a number")
    if not 0 <= out["temperature"] <= 2:
        raise HTTPException(400, "temperature must be between 0 and 2")
    return out


class Gateway:
    def __init__(
        self,
        settings: Settings,
        monitor: Monitor,
        scorer: Scorer,
        transport: httpx.AsyncBaseTransport | None = None,
        clock: Callable[[], float] = time.perf_counter,
    ) -> None:
        if not settings.upstream:
            raise ValueError("no upstream is set")
        headers = {}
        if settings.upstream_key:
            headers["authorization"] = f"Bearer {settings.upstream_key}"
        self.settings, self.monitor, self.scorer, self.clock = settings, monitor, scorer, clock
        self.http = httpx.AsyncClient(
            headers=headers,
            timeout=httpx.Timeout(120, connect=10),
            transport=transport,
            follow_redirects=False,
        )
        self.queue: asyncio.Queue[Exchange] = asyncio.Queue(QUEUE)
        self.missed = 0
        self.cosign_error: str | None = None
        self._pending: list[dict] = []
        self._worker: asyncio.Task | None = None

    def start(self) -> None:
        self._worker = asyncio.create_task(self._work())

    async def close(self) -> None:
        if self._worker:
            self._worker.cancel()
        await self.http.aclose()

    # -- passing requests on ------------------------------------------------

    async def chat(self, raw: Any) -> Response:
        body = checked(raw, self.monitor.bank.promised, self.settings.temperature)
        url = f"{self.settings.upstream}/chat/completions"
        started = self.clock()
        if body.get("stream"):
            request = self.http.build_request("POST", url, json=body)
            try:
                upstream = await self.http.send(request, stream=True)
            except httpx.HTTPError as error:
                raise HTTPException(502, "the provider could not be reached") from error
            return StreamingResponse(
                self._relay(upstream, body, started),
                status_code=upstream.status_code,
                media_type=upstream.headers.get("content-type", "text/event-stream"),
            )
        try:
            upstream = await self.http.post(url, json=body)
        except httpx.HTTPError as error:
            raise HTTPException(502, "the provider could not be reached") from error
        millis = max(1, round((self.clock() - started) * 1000))
        try:
            answer = upstream.json()
        except ValueError as error:
            raise HTTPException(502, "the provider sent something that is not JSON") from error
        if upstream.status_code == 200:
            self._keep_whole(body, answer, millis)
        return JSONResponse(answer, upstream.status_code)

    def _keep_whole(self, body: dict, answer: Any, millis: int) -> None:
        try:
            choice = answer["choices"][0]
            text = choice["message"].get("content") or ""
            tokens = int((answer.get("usage") or {}).get("completion_tokens") or 0)
            self._keep(body, str(answer.get("id", "")), text, choice, tokens, millis)
        except (KeyError, IndexError, TypeError, ValueError, AttributeError):
            self.missed += 1
            log.warning("a reply had an unexpected shape and was not logged")

    async def _relay(
        self, upstream: httpx.Response, body: dict, started: float
    ) -> AsyncIterator[bytes]:
        parts: list[str] = []
        size, reply_id, reason, tokens, done = 0, "", None, 0, False
        buffer = b""
        try:
            async for chunk in upstream.aiter_bytes():
                yield chunk
                if upstream.status_code != 200 or size > MAX_REPLY_CHARS:
                    continue
                buffer += chunk
                *lines, buffer = buffer.split(b"\n")
                for line in lines:
                    data = line.strip().removeprefix(b"data:").strip()
                    if not line.strip().startswith(b"data:"):
                        continue
                    if data == b"[DONE]":
                        done = True
                        continue
                    try:
                        event = json.loads(data)
                        reply_id = str(event.get("id") or reply_id)
                        tokens = int((event.get("usage") or {}).get("completion_tokens") or tokens)
                        for choice in event.get("choices") or []:
                            piece = (choice.get("delta") or {}).get("content") or ""
                            parts.append(piece)
                            size += len(piece)
                            reason = choice.get("finish_reason") or reason
                    except (ValueError, TypeError, AttributeError):
                        self.missed += 1
        finally:
            await upstream.aclose()
        if done and upstream.status_code == 200:
            millis = max(1, round((self.clock() - started) * 1000))
            self._keep(body, reply_id, "".join(parts), {"finish_reason": reason}, tokens, millis)

    def _keep(
        self, body: dict, reply_id: str, text: str, choice: dict, tokens: int, millis: int
    ) -> None:
        reason = choice.get("finish_reason")
        skipped = why_not_scored(body)
        if skipped is None and reason not in ("stop", "length"):
            skipped = "the reply ended in an unusual way"
        if skipped is None and not text:
            skipped = "the reply was empty"
        item = Exchange(
            reply_id,
            body["messages"],
            text,
            float(body["temperature"]),
            reason == "stop",
            tokens,
            millis,
            skipped,
        )
        try:
            self.queue.put_nowait(item)
        except asyncio.QueueFull:
            self.missed += 1

    # -- checking copies afterwards ------------------------------------------

    async def _work(self) -> None:
        while True:
            item = await self.queue.get()
            try:
                await self.check(item)
            except Exception:
                self.missed += 1
                log.exception("a reply could not be checked")
            finally:
                self.queue.task_done()

    async def check(self, x: Exchange) -> None:
        scores, skipped = None, x.skipped
        if skipped is None:
            scores = await asyncio.to_thread(
                self.scorer.score, x.messages, x.text, x.temperature, x.finished
            )
            if scores is None:
                skipped = "the reply was too long to score"
        request = json.dumps(x.messages, sort_keys=True, ensure_ascii=False)
        salt_in, request_seal = commit(request)
        salt_out, reply_seal = commit(x.text)
        self.monitor.observe(Reply(request_seal, reply_seal, x.tokens, x.millis, scores, skipped))
        self._pending.append(
            {
                "id": x.id,
                "entry": self.monitor.ledger.entries[-1],
                "request_salt": salt_in,
                "reply_salt": salt_out,
            }
        )
        if len(self.monitor.ledger) % CHECKPOINT_EVERY == 0:
            await self.sign()

    async def sign(self) -> None:
        ledger = self.monitor.ledger
        if not self._pending:
            return
        head = ledger.head(int(time.time() * 1000))
        signatures = {"buyer": self.monitor.buyer.sign(head)}
        batch, self._pending = self._pending, []
        if self.settings.cosign:
            signatures |= await self._ask_provider(head, batch)
        ledger.checkpoint(head, signatures)

    async def _ask_provider(self, head: dict, batch: list[dict]) -> dict[str, str]:
        url = f"{self.settings.upstream}/nikasha/cosign"
        try:
            r = await self.http.post(url, json={"head": head, "receipts": batch})
            r.raise_for_status()
            answer = r.json()
            key, signature = str(answer["key"]), str(answer["signature"])
        except (httpx.HTTPError, ValueError, KeyError, TypeError) as error:
            self.cosign_error = f"the provider did not sign ({type(error).__name__})"
            return {}
        known = self.monitor.keys.setdefault("provider", key)
        if known != key or not signature_ok(key, head, signature):
            self.cosign_error = "the provider's signature did not match"
            return {}
        self.cosign_error = None
        return {"provider": signature}
