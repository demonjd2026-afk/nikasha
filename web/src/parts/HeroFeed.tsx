import { useEffect, useMemo, useState } from "react";
import { bars, curve } from "../lib/curves";
import { odds } from "../lib/format";
import { still } from "../lib/motion";

const HONEST = 70;
const CHEAT = 26;
const HOLD = 26;
const W = 280;
const H = 74;

/** Recorded replies running through the real calculation, on a loop. */
export function HeroFeed({ go }: { go: boolean }) {
  const run = useMemo(() => curve([...bars.genuine.slice(0, HONEST), ...bars.int4.slice(0, CHEAT)]), []);
  const total = run.odds.length;
  const [n, setN] = useState(still ? total : 1);
  useEffect(() => {
    if (!go || still) return;
    const id = setInterval(() => {
      if (!document.hidden) setN((v) => (v >= total + HOLD ? 1 : v + 1));
    }, 130);
    return () => clearInterval(id);
  }, [go, total]);

  const seen = Math.min(n, total);
  const now = run.odds[seen - 1]!;
  const caught = run.caught !== null && seen >= run.caught;
  const y = (v: number) => H - 10 - ((Math.max(-1.5, Math.min(7, v)) + 1.5) / 8.5) * (H - 18);
  const line = run.odds
    .slice(0, seen)
    .map((v, i) => `${i ? "L" : "M"}${((i / (total - 1)) * W).toFixed(1)} ${y(v).toFixed(1)}`)
    .join("");
  return (
    <div className="feed" data-caught={caught}>
      <p className="feed-top">
        <span>Provider says</span>
        <strong>Qwen2.5-0.5B</strong>
      </p>
      <svg viewBox={`0 0 ${W} ${H}`} aria-hidden="true">
        <line x1="0" x2={W} y1={y(3)} y2={y(3)} />
        <path d={line} />
        <circle cx={((seen - 1) / (total - 1)) * W} cy={y(now)} r="4" />
      </svg>
      <p className="feed-end">
        <strong>{caught ? "Not the promised model" : "Looks right"}</strong>
        <span>
          Reply {seen}, {odds(now)}
        </span>
      </p>
    </div>
  );
}
