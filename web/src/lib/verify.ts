/** Checks an evidence pack in the browser. Mirrors nikasha/pack.py. */

import { ed25519 } from "@noble/curves/ed25519.js";
import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex, concatBytes, hexToBytes, utf8ToBytes } from "@noble/hashes/utils.js";
import { Evidence } from "./evidence";

type Json = null | boolean | number | string | Json[] | { [key: string]: Json };

export interface Receipt {
  seq: number;
  reply: string;
  scores: { logp: Record<string, number> } | null;
  [key: string]: unknown;
}

export interface Checkpoint {
  head: { log: string; size: number; root: string; at: number };
  signatures: Record<string, string>;
}

export interface Pack {
  format: string;
  note: string;
  bank: {
    promised: string;
    title: string;
    reference: string;
    allowed: string[];
    suspects: Record<string, string>;
  };
  keys: Record<string, string>;
  receipts: Receipt[];
  checkpoints: Checkpoint[];
  verdict: { odds: number; alarm_at: number | null; replies: number; scored: number };
}

export interface Check {
  check: string;
  ok: boolean;
  detail: string;
}

/** Same bytes as Python's json.dumps(sort_keys, ensure_ascii, no spaces). */
export function canonical(v: Json): string {
  if (typeof v === "number") {
    if (!Number.isSafeInteger(v)) throw new Error("receipts hold whole numbers");
    return Object.is(v, -0) ? "0" : String(v);
  }
  if (typeof v === "string") {
    return JSON.stringify(v).replace(
      /[\u007f-\uffff]/g,
      (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, "0")}`,
    );
  }
  if (v === null || typeof v === "boolean") return String(v);
  if (Array.isArray(v)) return `[${v.map(canonical).join(",")}]`;
  const keys = Object.keys(v).sort();
  return `{${keys.map((k) => `${canonical(k)}:${canonical(v[k]!)}`).join(",")}}`;
}

const LEAF = new Uint8Array([0]);
const NODE = new Uint8Array([1]);

export const leafHash = (entry: unknown): Uint8Array =>
  sha256(concatBytes(LEAF, utf8ToBytes(canonical(entry as Json))));

function merkleRoot(leaves: Uint8Array[], from = 0, to = leaves.length): Uint8Array {
  const n = to - from;
  if (n === 0) return sha256(new Uint8Array());
  if (n === 1) return leaves[from]!;
  let k = 1;
  while (k * 2 < n) k *= 2;
  const left = merkleRoot(leaves, from, from + k);
  return sha256(concatBytes(NODE, left, merkleRoot(leaves, from + k, to)));
}

function signatureOk(key: string | undefined, head: unknown, signature: string): boolean {
  if (!key) return false;
  try {
    const message = utf8ToBytes(canonical(head as Json));
    return ed25519.verify(hexToBytes(signature), message, hexToBytes(key));
  } catch {
    return false;
  }
}

export function verify(pack: Pack): { ok: boolean; checks: Check[] } {
  const checks: Check[] = [];
  const say = (check: string, ok: boolean, detail: string) => checks.push({ check, ok, detail });
  try {
    if (pack.format !== "nikasha-pack/1") throw new Error("unknown format");
    const { receipts, checkpoints } = pack;
    const leaves = receipts.map(leafHash);
    say("Order", receipts.every((r, i) => r.seq === i), `${receipts.length} receipts in order`);

    const bad = checkpoints.find(
      ({ head }) =>
        !(head.size > 0 && head.size <= leaves.length) ||
        bytesToHex(merkleRoot(leaves, 0, head.size)) !== head.root,
    );
    const covered = Math.max(0, ...checkpoints.map((c) => c.head.size));
    const whole = !bad && covered === leaves.length && covered > 0;
    say(
      "Log",
      whole,
      whole
        ? `All ${covered} receipts match ${checkpoints.length} signed checkpoints`
        : bad
          ? `A receipt was changed before checkpoint ${bad.head.size}`
          : `Only ${covered} of ${leaves.length} receipts are covered by a checkpoint`,
    );

    const signed =
      checkpoints.length > 0 &&
      checkpoints.every(
        ({ head, signatures }) =>
          "buyer" in signatures &&
          Object.entries(signatures).every(([who, s]) => signatureOk(pack.keys[who], head, s)),
      );
    const last = checkpoints.at(-1);
    const who = last ? Object.keys(last.signatures).sort().join(" and ") : "";
    say("Signatures", signed, signed ? `Signed by ${who}` : "A signature does not match");

    const ev = new Evidence(
      pack.bank.reference,
      pack.bank.allowed,
      Object.keys(pack.bank.suspects),
    );
    let alarmAt: number | null = null;
    for (const r of receipts) {
      if (!r.scores) continue;
      ev.update(Object.fromEntries(Object.entries(r.scores.logp).map(([k, v]) => [k, v / 1e6])));
      if (alarmAt === null && ev.alarm) alarmAt = r.seq + 1;
    }
    const same =
      Math.abs(ev.log10 - pack.verdict.odds) <= 0.01 && alarmAt === pack.verdict.alarm_at;
    say(
      "Verdict",
      same,
      same
        ? "Worked out again from the scores, same answer"
        : "The stated verdict does not follow from the scores",
    );
  } catch {
    say("File", false, "This is not a complete evidence pack");
  }
  return { ok: checks.every((c) => c.ok), checks };
}
