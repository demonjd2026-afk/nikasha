import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { canonical, verify, type Pack } from "./verify";

const load = (): Pack =>
  JSON.parse(readFileSync(new URL("../../../tests/fixtures/pack.json", import.meta.url), "utf8"));

test("a pack made by the Python server passes in the browser", () => {
  const result = verify(load());
  expect(result.checks.filter((c) => !c.ok)).toEqual([]);
  expect(result.ok).toBe(true);
});

test("changing one score breaks the log", () => {
  const pack = load();
  pack.receipts[3]!.scores!.logp.genuine! += 1;
  const failed = verify(pack).checks.filter((c) => !c.ok);
  expect(failed.map((c) => c.check)).toContain("Log");
});

test("a changed verdict or key is noticed", () => {
  const a = load();
  a.verdict.odds += 1;
  expect(verify(a).ok).toBe(false);
  const b = load();
  b.keys.buyer = "00".repeat(32);
  expect(verify(b).ok).toBe(false);
  expect(verify({} as Pack).ok).toBe(false);
});

test("text is written the way Python writes it", () => {
  expect(canonical({ b: "नि\n", a: [1, null, true] })).toBe('{"a":[1,null,true],"b":"\\u0928\\u093f\\n"}');
  expect(() => canonical(1.5)).toThrow();
});
