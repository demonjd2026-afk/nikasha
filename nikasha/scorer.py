"""Score real replies with a trusted copy of the promised model.

Needs the ``models`` extra (PyTorch and Transformers). For each reply it returns
ln P(reply | version) for every version in the bank, together with the value and
spread each version would expect of its own output, which the cause check uses.
"""

from __future__ import annotations

import gc
import json
from dataclasses import dataclass
from pathlib import Path
from typing import Any

from .monitor import Bank, Scores

MAX_CONTEXT = 4096


@dataclass(frozen=True)
class Version:
    name: str
    model: str
    revision: str | None = None
    change: str = "none"  # none | bf16 | int8 | int4
    temperature: float = 1.0  # multiplies the temperature the buyer asked for
    system: str | None = None  # hidden instructions


def read_bank(path: str | Path) -> tuple[Bank, list[Version]]:
    spec = json.loads(Path(path).read_text())
    versions = [Version(**v) for v in spec["versions"]]
    bank = Bank(
        spec["promised"],
        spec["reference"],
        tuple(spec["allowed"]),
        spec["suspects"],
        spec.get("title", ""),
    )
    missing = set(bank.versions) - {v.name for v in versions}
    if missing:
        raise ValueError(f"the bank does not define: {', '.join(sorted(missing))}")
    return bank, [v for v in versions if v.name in bank.versions]


def compress(weight: Any, bits: int, group: int | None) -> Any:
    """Round weights to ``bits`` bits, one scale per row or per group of a row."""
    limit = 2 ** (bits - 1) - 1
    size = group if group and weight.shape[1] % group == 0 else weight.shape[1]
    parts = weight.reshape(weight.shape[0], -1, size)
    scale = parts.abs().amax(-1, keepdim=True).clamp(min=1e-9) / limit
    return ((parts / scale).round().clamp(-limit, limit) * scale).reshape(weight.shape)


def load_model(v: Version) -> Any:
    import torch
    from transformers import AutoModelForCausalLM

    dtype = torch.bfloat16 if v.change == "bf16" else torch.float32
    model = AutoModelForCausalLM.from_pretrained(
        v.model, revision=v.revision, dtype=dtype, trust_remote_code=False, use_safetensors=True
    ).eval()
    if v.change in ("int8", "int4"):
        bits, group = (8, None) if v.change == "int8" else (4, 32)
        with torch.no_grad():
            for name, layer in model.named_modules():
                if isinstance(layer, torch.nn.Linear) and "lm_head" not in name:
                    layer.weight.data = compress(layer.weight.data, bits, group)
    elif v.change not in ("none", "bf16"):
        raise ValueError(f"unknown change: {v.change}")
    gc.collect()
    return model


def with_system(messages: list[dict], text: str | None) -> list[dict]:
    if not text:
        return messages
    if messages and messages[0]["role"] == "system":
        return [{"role": "system", "content": f"{text}\n{messages[0]['content']}"}, *messages[1:]]
    return [{"role": "system", "content": text}, *messages]


class ModelScorer:
    def __init__(self, bank: Bank, versions: list[Version]) -> None:
        from transformers import AutoTokenizer

        self.bank, self.versions = bank, versions
        main = next(v for v in versions if v.name == bank.reference)
        self.tokenizer = AutoTokenizer.from_pretrained(main.model, revision=main.revision)
        self._models: dict[tuple, Any] = {}
        for v in versions:
            key = (v.model, v.revision, v.change)
            if key not in self._models:
                self._models[key] = load_model(v)

    def prompt_ids(self, messages: list[dict]) -> list[int]:
        text = self.tokenizer.apply_chat_template(
            messages, tokenize=False, add_generation_prompt=True
        )
        return self.tokenizer(text, add_special_tokens=False)["input_ids"]

    def score(
        self, messages: list[dict], reply: str, temperature: float, finished: bool
    ) -> Scores | None:
        import torch

        ids = self.tokenizer(reply, add_special_tokens=False)["input_ids"]
        if finished:
            ids = [*ids, self.tokenizer.eos_token_id]
        if not ids:
            return None
        target = torch.tensor(ids)[:, None]
        raw: dict[tuple, Any] = {}
        logp, expected, variance = {}, {}, {}
        with torch.inference_mode():
            for v in self.versions:
                key = (v.model, v.revision, v.change)
                run = (key, v.system)
                if run not in raw:
                    prompt = self.prompt_ids(with_system(messages, v.system))
                    if len(prompt) + len(ids) > MAX_CONTEXT:
                        return None
                    row = torch.tensor([prompt + ids[:-1]])
                    out = self._models[key](row, logits_to_keep=len(ids))
                    raw[run] = out.logits[0].double()
                logits = raw[run]
                width = min(x.shape[-1] for x in raw.values())
                lp = torch.log_softmax(logits[:, :width] / (temperature * v.temperature), -1)
                p = lp.exp()
                mean = (p * lp).sum(-1)
                logp[v.name] = lp.gather(1, target).sum().item()
                expected[v.name] = mean.sum().item()
                variance[v.name] = ((p * lp**2).sum(-1) - mean**2).sum().item()
        return Scores.from_floats(logp, expected, variance)
