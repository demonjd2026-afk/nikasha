"""A log that shows if anyone changed it.

Receipts go into a Merkle tree (the RFC 6962 construction used by Certificate
Transparency). A signed checkpoint covers every receipt before it: change,
remove or reorder one and the checkpoint no longer matches. The buyer signs, and
a provider that supports it signs the same checkpoint after comparing the
receipts with its own records.

A provider's signature means "these are the replies I sent". It does not mean
the provider agrees with the verdict.

Receipts contain only whole numbers and text, so that Python and JavaScript
write exactly the same bytes.
"""

from __future__ import annotations

import hashlib
import json
import secrets
from collections.abc import Sequence
from typing import Any

from cryptography.exceptions import InvalidSignature
from cryptography.hazmat.primitives.asymmetric.ed25519 import (
    Ed25519PrivateKey,
    Ed25519PublicKey,
)
from cryptography.hazmat.primitives.serialization import Encoding, PublicFormat

EMPTY_ROOT = hashlib.sha256(b"").digest()


def canonical(value: Any) -> bytes:
    _reject_floats(value)
    return json.dumps(
        value, sort_keys=True, separators=(",", ":"), ensure_ascii=True, allow_nan=False
    ).encode()


def _reject_floats(value: Any) -> None:
    if isinstance(value, float):
        raise TypeError("receipts hold whole numbers, not decimals")
    if isinstance(value, dict):
        for item in value.values():
            _reject_floats(item)
    elif isinstance(value, list | tuple):
        for item in value:
            _reject_floats(item)


def leaf_hash(entry: Any) -> bytes:
    return hashlib.sha256(b"\x00" + canonical(entry)).digest()


def _node(left: bytes, right: bytes) -> bytes:
    return hashlib.sha256(b"\x01" + left + right).digest()


def _split(n: int) -> int:
    """Largest power of two smaller than n."""
    return 1 << ((n - 1).bit_length() - 1)


def merkle_root(leaves: Sequence[bytes]) -> bytes:
    n = len(leaves)
    if n == 0:
        return EMPTY_ROOT
    if n == 1:
        return leaves[0]
    k = _split(n)
    return _node(merkle_root(leaves[:k]), merkle_root(leaves[k:]))


def inclusion_proof(leaves: Sequence[bytes], index: int) -> list[bytes]:
    if not 0 <= index < len(leaves):
        raise IndexError(index)
    if len(leaves) == 1:
        return []
    k = _split(len(leaves))
    if index < k:
        return [*inclusion_proof(leaves[:k], index), merkle_root(leaves[k:])]
    return [*inclusion_proof(leaves[k:], index - k), merkle_root(leaves[:k])]


def verify_inclusion(
    leaf: bytes, index: int, size: int, proof: Sequence[bytes], root: bytes
) -> bool:
    if not 0 <= index < size:
        return False
    fn, sn, value = index, size - 1, leaf
    for part in proof:
        if sn == 0:
            return False
        if fn & 1 or fn == sn:
            value = _node(part, value)
            while not fn & 1 and fn:
                fn >>= 1
                sn >>= 1
        else:
            value = _node(value, part)
        fn >>= 1
        sn >>= 1
    return sn == 0 and value == root


def commit(text: str) -> tuple[str, str]:
    """Return (salt, commitment). The log keeps the commitment, the buyer the salt."""
    salt = secrets.token_hex(16)
    return salt, commitment(salt, text)


def commitment(salt: str, text: str) -> str:
    return hashlib.sha256(bytes.fromhex(salt) + text.encode()).hexdigest()


class Signer:
    def __init__(self, key: Ed25519PrivateKey | None = None) -> None:
        self._key = key or Ed25519PrivateKey.generate()

    @classmethod
    def from_hex(cls, seed: str) -> Signer:
        return cls(Ed25519PrivateKey.from_private_bytes(bytes.fromhex(seed)))

    @property
    def public(self) -> str:
        return self._key.public_key().public_bytes(Encoding.Raw, PublicFormat.Raw).hex()

    def sign(self, head: dict) -> str:
        return self._key.sign(canonical(head)).hex()


def signature_ok(public: str, head: dict, signature: str) -> bool:
    try:
        key = Ed25519PublicKey.from_public_bytes(bytes.fromhex(public))
        key.verify(bytes.fromhex(signature), canonical(head))
    except (InvalidSignature, ValueError, TypeError):
        return False
    return True


class Ledger:
    def __init__(self, log_id: str) -> None:
        self.log_id = log_id
        self.entries: list[dict] = []
        self.checkpoints: list[dict] = []
        self._leaves: list[bytes] = []
        self._peaks: list[tuple[int, bytes]] = []  # (size, hash) of perfect subtrees

    def __len__(self) -> int:
        return len(self.entries)

    def append(self, entry: dict) -> str:
        leaf = leaf_hash(entry)
        self.entries.append(entry)
        self._leaves.append(leaf)
        size, value = 1, leaf
        while self._peaks and self._peaks[-1][0] == size:
            _, left = self._peaks.pop()
            size, value = size * 2, _node(left, value)
        self._peaks.append((size, value))
        return leaf.hex()

    @property
    def root(self) -> str:
        if not self._peaks:
            return EMPTY_ROOT.hex()
        value = self._peaks[-1][1]
        for _, left in reversed(self._peaks[:-1]):
            value = _node(left, value)
        return value.hex()

    def proof(self, index: int) -> list[str]:
        return [p.hex() for p in inclusion_proof(self._leaves, index)]

    def head(self, at_ms: int) -> dict:
        return {"log": self.log_id, "size": len(self), "root": self.root, "at": at_ms}

    def checkpoint(self, head: dict, signatures: dict[str, str]) -> dict:
        point = {"head": head, "signatures": dict(signatures)}
        self.checkpoints.append(point)
        return point
