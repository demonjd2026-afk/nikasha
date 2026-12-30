"""Settings come from the environment only. Nothing here is ever sent to a browser."""

from __future__ import annotations

import os
from dataclasses import dataclass


@dataclass(frozen=True)
class Settings:
    upstream: str | None = None  # e.g. http://localhost:9000/v1
    upstream_key: str | None = None
    token: str | None = None  # callers of the gateway must send this
    bank: str = "banks/qwen2.5-0.5b.json"
    buyer_key: str | None = None  # 32-byte hex seed; without it a new key is made at start
    cosign: bool = False  # ask the provider to sign checkpoints too
    temperature: float = 1.0  # sent when the caller leaves it out
    web: str = "web/dist"
    requests_per_minute: int = 600

    @classmethod
    def from_env(cls) -> Settings:
        e = os.environ.get
        upstream = (e("NIKASHA_UPSTREAM") or "").rstrip("/") or None
        if upstream and not upstream.startswith(("http://", "https://")):
            raise ValueError("NIKASHA_UPSTREAM must start with http:// or https://")
        token = e("NIKASHA_TOKEN") or None
        if upstream and not token:
            raise ValueError("set NIKASHA_TOKEN before switching the gateway on")
        return cls(
            upstream=upstream,
            upstream_key=e("NIKASHA_UPSTREAM_KEY") or None,
            token=token,
            bank=e("NIKASHA_BANK") or cls.bank,
            buyer_key=e("NIKASHA_BUYER_KEY") or None,
            cosign=(e("NIKASHA_COSIGN") or "").lower() in ("1", "true", "yes"),
            temperature=float(e("NIKASHA_TEMPERATURE") or 1.0),
            web=e("NIKASHA_WEB") or cls.web,
            requests_per_minute=int(e("NIKASHA_REQUESTS_PER_MINUTE") or 600),
        )
