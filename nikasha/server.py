"""The web app: API, gateway and the built website, from one process."""

import hmac
import re
import time
from collections import OrderedDict, deque
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Annotated

from fastapi import Depends, FastAPI, HTTPException, Query, Request
from fastapi.responses import FileResponse, JSONResponse
from pydantic import BaseModel, Field

from . import __version__, pack, recording
from .gateway import Gateway
from .ledger import Signer
from .monitor import Monitor
from .replay import CHOICES, Session, Sessions
from .settings import Settings

MAX_BODY = 2_000_000
HEADERS = {
    "content-security-policy": (
        "default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; "
        "object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'"
    ),
    "x-content-type-options": "nosniff",
    "referrer-policy": "no-referrer",
    "permissions-policy": "camera=(), microphone=(), geolocation=()",
    "cross-origin-opener-policy": "same-origin",
}


class Start(BaseModel):
    sealed: bool = False


class Advance(BaseModel):
    replies: int = Field(5, ge=1, le=50)
    served: str = Field("genuine", max_length=32)
    share: float = Field(1.0, ge=0, le=1)
    slow: float = Field(0.0, ge=0, le=0.9)


class RateLimit:
    def __init__(self, per_minute: int, clients: int = 5000) -> None:
        self.per_minute, self.clients = per_minute, clients
        self._seen: OrderedDict[str, deque[float]] = OrderedDict()

    def allow(self, who: str) -> bool:
        now = time.monotonic()
        times = self._seen.setdefault(who, deque())
        self._seen.move_to_end(who)
        while len(self._seen) > self.clients:
            self._seen.popitem(last=False)
        while times and now - times[0] > 60:
            times.popleft()
        if len(times) >= self.per_minute:
            return False
        times.append(now)
        return True


def live_gateway(settings: Settings) -> Gateway:
    from .scorer import ModelScorer, read_bank

    bank, versions = read_bank(settings.bank)
    buyer = Signer.from_hex(settings.buyer_key) if settings.buyer_key else Signer()
    monitor = Monitor(f"live-{int(time.time())}", bank, buyer)
    return Gateway(settings, monitor, ModelScorer(bank, versions))


def create_app(settings: Settings | None = None, gateway: Gateway | None = None) -> FastAPI:
    settings = settings or Settings.from_env()
    sessions = Sessions(recording.load())
    limit = RateLimit(settings.requests_per_minute)

    @asynccontextmanager
    async def lifespan(app: FastAPI) -> AsyncIterator[None]:
        live = gateway or (live_gateway(settings) if settings.upstream else None)
        app.state.live = live
        if live:
            live.start()
        yield
        if live:
            await live.close()

    app = FastAPI(title="Nikasha", version=__version__, lifespan=lifespan, redoc_url=None)

    @app.middleware("http")
    async def guard(request: Request, call_next):
        path = request.url.path
        if path.startswith(("/api", "/v1")):
            size = request.headers.get("content-length", "0")
            if request.method == "POST" and "content-length" not in request.headers:
                response = JSONResponse({"detail": "send a content length"}, 411)
            elif not size.isdigit() or int(size) > MAX_BODY:
                response = JSONResponse({"detail": "the request is too large"}, 413)
            elif not limit.allow(request.client.host if request.client else "-"):
                response = JSONResponse({"detail": "too many requests, wait a minute"}, 429)
            else:
                response = await call_next(request)
            response.headers["cache-control"] = "no-store"
        else:
            response = await call_next(request)
        for key, value in HEADERS.items():
            if not (key == "content-security-policy" and path == "/docs"):
                response.headers.setdefault(key, value)
        return response

    def find(key: str) -> Session:
        s = sessions.get(key) if re.fullmatch(r"[\w-]{16}", key) else None
        if s is None:
            raise HTTPException(404, "this session has ended, start a new one")
        return s

    def live(request: Request) -> Gateway:
        gw = request.app.state.live
        if gw is None:
            raise HTTPException(404, "the live gateway is switched off")
        sent = request.headers.get("authorization", "").removeprefix("Bearer ")
        if not hmac.compare_digest(sent.encode(), (settings.token or "").encode()):
            raise HTTPException(401, "send the gateway token")
        return gw

    Found = Annotated[Session, Depends(find)]
    Live = Annotated[Gateway, Depends(live)]

    @app.get("/api/health")
    def health(request: Request) -> dict:
        on = request.app.state.live is not None
        return {"ok": True, "version": __version__, "live": on}

    @app.get("/api/choices")
    def choices() -> dict:
        return {"choices": CHOICES, "bank": sessions.rec.bank.as_dict()}

    @app.post("/api/sessions", status_code=201)
    def start(body: Start) -> dict:
        return sessions.create(body.sealed).state()

    @app.post("/api/sessions/{key}/advance")
    def advance(s: Found, body: Advance) -> dict:
        with s.lock:
            if s.revealed:
                raise HTTPException(409, "the answer is out, start a new session")
            try:
                points = s.advance(body.replies, body.served, body.share, body.slow)
            except ValueError as error:
                raise HTTPException(422, str(error)) from error
            return {"points": points, "state": s.state()}

    @app.post("/api/sessions/{key}/reveal")
    def reveal(s: Found) -> dict:
        with s.lock:
            answer = s.reveal()
        if answer is None:
            raise HTTPException(409, "this session is not sealed")
        return answer

    @app.get("/api/sessions/{key}/pack")
    def session_pack(s: Found) -> dict:
        with s.lock:
            s.sign()
            return pack.build(
                s.monitor,
                "Made from recorded lab replies. Speeds are simulated and both keys "
                "belong to this demo.",
            )

    @app.post("/v1/chat/completions")
    async def chat(request: Request, gw: Live):
        try:
            body = await request.json()
        except ValueError as error:
            raise HTTPException(400, "the request is not JSON") from error
        return await gw.chat(body)

    @app.get("/api/live")
    def live_state(gw: Live, after: Annotated[int, Query(ge=0)] = 0) -> dict:
        return {
            "points": gw.monitor.points[after : after + 500],
            "state": {
                "id": "live",
                "seal": None,
                "full": False,
                **gw.monitor.summary(),
                "waiting": gw.queue.qsize(),
                "missed": gw.missed,
                "cosign_error": gw.cosign_error,
            },
        }

    @app.get("/api/live/pack")
    async def live_pack(gw: Live) -> dict:
        await gw.sign()
        return pack.build(gw.monitor, "Made from live gateway traffic.")

    web = Path(settings.web).resolve()

    @app.get("/{path:path}", include_in_schema=False)
    def site(path: str) -> FileResponse:
        if path.startswith(("api/", "v1/")):
            raise HTTPException(404, "not found")
        file = (web / path).resolve()
        if path and file.is_file() and file.is_relative_to(web):
            hashed = path.startswith("assets/")
            age = "public, max-age=31536000, immutable" if hashed else "public, max-age=3600"
            return FileResponse(file, headers={"cache-control": age})
        page = web / "index.html"
        if not page.is_file():
            raise HTTPException(503, "build the website first: npm --prefix web run build")
        return FileResponse(page, headers={"cache-control": "no-cache"})

    return app
