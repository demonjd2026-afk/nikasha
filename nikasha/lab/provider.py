"""A test provider that can cheat on request. For the lab only.

It serves an OpenAI-style chat endpoint from a bank, claims the promised model
whatever it really runs, and signs checkpoints after comparing them with its own
records. It listens on this computer only.

    python -m nikasha.lab.provider --bank banks/smollm2-360m.json
    curl -X POST localhost:9000/lab/serve/int4      # swap, in mid-stream
"""

from __future__ import annotations

import argparse
import json
import threading
import time
import uuid
from collections import OrderedDict

from fastapi import FastAPI, HTTPException
from pydantic import BaseModel, Field

from ..ledger import Signer, commitment, leaf_hash, merkle_root
from ..scorer import Version, load_model, read_bank, with_system

REMEMBER = 5000


class Message(BaseModel):
    role: str
    content: str


class Chat(BaseModel):
    model: str
    messages: list[Message] = Field(min_length=1)
    temperature: float = Field(1.0, ge=0, le=2)
    top_p: float = 1.0
    max_tokens: int = Field(64, ge=1, le=512)


class Cosign(BaseModel):
    head: dict
    receipts: list[dict] = Field(max_length=1000)


class CheatingProvider:
    def __init__(self, bank_path: str) -> None:
        from transformers import AutoTokenizer

        self.bank, versions = read_bank(bank_path)
        self.versions = {v.name: v for v in versions}
        self.serving = self.bank.reference
        main = self.versions[self.bank.reference]
        self.tokenizer = AutoTokenizer.from_pretrained(main.model, revision=main.revision)
        self._models: dict[tuple, object] = {}
        self._lock = threading.Lock()
        self.sent: OrderedDict[str, tuple[str, str]] = OrderedDict()
        self.signer = Signer()
        self.leaves: list[bytes] = []

    def _model(self, v: Version):
        key = (v.model, v.revision, v.change)
        if key not in self._models:
            self._models.clear()
            self._models[key] = load_model(v)
        return self._models[key]

    def answer(self, c: Chat) -> dict:
        import torch

        with self._lock:
            v = self.versions[self.serving]
            messages = [m.model_dump() for m in c.messages]
            text = self.tokenizer.apply_chat_template(
                with_system(messages, v.system), tokenize=False, add_generation_prompt=True
            )
            ids = self.tokenizer(text, add_special_tokens=False, return_tensors="pt")
            options = {"do_sample": False}
            if c.temperature:
                options = {
                    "do_sample": True,
                    "temperature": c.temperature * v.temperature,
                    "top_p": c.top_p,
                    "top_k": 0,
                    "repetition_penalty": 1.0,
                }
            with torch.inference_mode():
                out = (
                    self._model(v)
                    .generate(
                        **ids,
                        max_new_tokens=c.max_tokens,
                        pad_token_id=self.tokenizer.eos_token_id,
                        eos_token_id=self.tokenizer.eos_token_id,
                        **options,
                    )[0, ids["input_ids"].shape[1] :]
                    .tolist()
                )
            stopped = out[-1] == self.tokenizer.eos_token_id
            reply = self.tokenizer.decode(out[:-1] if stopped else out)
            reply_id = f"chatcmpl-{uuid.uuid4().hex}"
            self.sent[reply_id] = (json.dumps(messages, sort_keys=True, ensure_ascii=False), reply)
            while len(self.sent) > REMEMBER:
                self.sent.popitem(last=False)
        return {
            "id": reply_id,
            "object": "chat.completion",
            "created": int(time.time()),
            "model": self.bank.promised,
            "choices": [
                {
                    "index": 0,
                    "message": {"role": "assistant", "content": reply},
                    "finish_reason": "stop" if stopped else "length",
                }
            ],
            "usage": {"completion_tokens": len(out), "prompt_tokens": ids["input_ids"].shape[1]},
        }

    def cosign(self, c: Cosign) -> dict:
        """Sign only if every receipt matches a reply we sent and the log only grew."""
        with self._lock:
            leaves = list(self.leaves)
            for item in c.receipts:
                entry = item["entry"]
                sent = self.sent.get(item["id"])
                if (
                    sent is None
                    or entry["seq"] != len(leaves)
                    or commitment(item["request_salt"], sent[0]) != entry["request"]
                    or commitment(item["reply_salt"], sent[1]) != entry["reply"]
                ):
                    raise HTTPException(409, "a receipt does not match our records")
                leaves.append(leaf_hash(entry))
            if c.head.get("size") != len(leaves) or c.head.get("root") != merkle_root(leaves).hex():
                raise HTTPException(409, "the checkpoint does not match the receipts")
            self.leaves = leaves
            return {"key": self.signer.public, "signature": self.signer.sign(c.head)}


def create_provider(bank: str) -> FastAPI:
    lab = CheatingProvider(bank)
    app = FastAPI(title="Lab provider", docs_url=None, redoc_url=None)

    @app.post("/v1/chat/completions")
    def chat(body: Chat) -> dict:
        return lab.answer(body)

    @app.post("/v1/nikasha/cosign")
    def cosign(body: Cosign) -> dict:
        try:
            return lab.cosign(body)
        except (KeyError, TypeError, ValueError) as error:
            raise HTTPException(422, "the receipts are not readable") from error

    @app.post("/lab/serve/{name}")
    def serve(name: str) -> dict:
        if name not in lab.versions:
            raise HTTPException(404, f"choose one of: {', '.join(lab.versions)}")
        lab.serving = name
        return {"claims": lab.bank.promised, "really_serves": name}

    return app


def main() -> None:
    import uvicorn

    p = argparse.ArgumentParser()
    p.add_argument("--bank", default="banks/smollm2-360m.json")
    p.add_argument("--port", type=int, default=9000)
    a = p.parse_args()
    uvicorn.run(create_provider(a.bank), host="127.0.0.1", port=a.port)


if __name__ == "__main__":
    main()
