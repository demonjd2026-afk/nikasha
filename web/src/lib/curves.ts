/** Odds worked out in the browser from the recorded replies. */
import recorded from "../data/stone.json";
import { ALARM_LOG10, Evidence } from "./evidence";

export type Kind = keyof typeof recorded.bars;
export const { bank, versions, bars } = recorded;

export function curve(rows: number[][]): { odds: number[]; caught: number | null } {
  const ev = new Evidence(bank.reference, bank.allowed, Object.keys(bank.suspects));
  let caught: number | null = null;
  const odds = rows.map((row, i) => {
    const o = ev.update(Object.fromEntries(versions.map((v, k) => [v, row[k]!])));
    if (caught === null && o >= ALARM_LOG10) caught = i + 1;
    return o;
  });
  return { odds, caught };
}
