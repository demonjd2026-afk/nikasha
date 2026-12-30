"""Commands: ``nikasha serve``, ``nikasha verify pack.json``, ``nikasha key``."""

from __future__ import annotations

import argparse
import json
import secrets
import sys


def main() -> int:
    p = argparse.ArgumentParser(prog="nikasha")
    sub = p.add_subparsers(dest="command", required=True)
    serve = sub.add_parser("serve", help="run the website, API and gateway")
    serve.add_argument("--host", default="127.0.0.1")
    serve.add_argument("--port", type=int, default=8000)
    check = sub.add_parser("verify", help="check an evidence pack without trusting its maker")
    check.add_argument("file")
    sub.add_parser("key", help="make a signing key for NIKASHA_BUYER_KEY")
    a = p.parse_args()

    if a.command == "serve":
        import uvicorn

        uvicorn.run("nikasha.server:create_app", factory=True, host=a.host, port=a.port)
        return 0
    if a.command == "key":
        print(secrets.token_hex(32))
        return 0

    from .pack import verify

    with open(a.file, encoding="utf-8") as f:
        result = verify(json.load(f))
    for c in result["checks"]:
        print(f"{'ok  ' if c['ok'] else 'FAIL'}  {c['check']}: {c['detail']}")
    return 0 if result["ok"] else 1


if __name__ == "__main__":
    sys.exit(main())
