import {
  ArrowsInIcon,
  ArrowsInSimpleIcon,
  ChartLineUpIcon,
  ClockCounterClockwiseIcon,
  EyeSlashIcon,
  type Icon,
  LightningIcon,
  ListChecksIcon,
  ScissorsIcon,
  ShieldCheckIcon,
  WarningIcon,
} from "@phosphor-icons/react";
import { motion, useInView } from "motion/react";
import { useEffect, useMemo, useRef, useState } from "react";
import results from "../../../data/results.json";
import { bars, curve } from "../lib/curves";
import { OUT, still } from "../lib/motion";
import { Badge } from "./Dash";
import { Tabs } from "./Tabs";
import { Card, SectionHead, Ticker } from "./ui";

interface Row {
  served: string;
  share: number;
  start: number;
  runs: number;
  caught: number;
  false_alarms: number | null;
  simple_check: number | null;
  typical_replies: number | null;
}
const rows = results.rows as Row[];
const find = (served: string, share = 1, start = 0) =>
  rows.find((r) => r.served === served && r.share === share && r.start === start)!;
const honest = [find("genuine"), find("bf16")];
const runs = honest.reduce((n, r) => n + r.runs, 0);
const wrong = (key: "false_alarms" | "simple_check") =>
  honest.reduce((n, r) => n + Math.round((r[key] ?? 0) * r.runs), 0);

const TABLE: [Icon, string, string, Row][] = [
  [ClockCounterClockwiseIcon, "Older, cheaper model", "every request", find("older")],
  [ArrowsInIcon, "4-bit compression", "every request", find("int4")],
  [EyeSlashIcon, "Hidden instructions", "wording not in its list", find("hidden prompt")],
  [ArrowsInIcon, "4-bit compression", "1 request in 10", find("int4", 0.1)],
  [ScissorsIcon, "20% of weights removed", "a cheat not in its list", find("prune")],
  [ArrowsInSimpleIcon, "8-bit compression", "every request", find("int8")],
  [ArrowsInSimpleIcon, "8-bit compression", "1 request in 10", find("int8", 0.1)],
];

export function Results() {
  return (
    <section id="results" data-nav className="wrap results-set">
      <SectionHead
        icon={ChartLineUpIcon}
        title="What it catches, and what it misses"
        tag="Recorded answers from Qwen2.5-0.5B in English, Hindi and Telugu, replayed 300 times for each cheat."
      />
      <div className="bento">
        <Race />
        <Honest />
        <Card className="b-swap">
          <LightningIcon className="corner" weight="duotone" aria-hidden="true" />
          <p className="huge">
            <Ticker value={find("int4", 1, 500).typical_replies!} />
          </p>
          <h3>replies to notice a swap to 4-bit in mid-stream</h3>
          <p>After 500 honest replies first. For 8-bit it takes about {find("int8", 1, 500).typical_replies}.</p>
        </Card>
        <Caught />
        <Card className="b-miss">
          <h3>
            <Badge icon={WarningIcon} />
            The one it misses
          </h3>
          <p>
            8-bit compression on 1 request in 10 was caught in {(find("int8", 0.1).caught * 100).toFixed(1)}% of
            runs. The change is too small and too rare, and we would rather tell you.
          </p>
        </Card>
      </div>
    </section>
  );
}

const LINES = [
  ["older", "Older model", "bad"],
  ["int8", "8-bit copy", "warn"],
  ["genuine", "Promised model", "gold"],
] as const;

function Race() {
  const lines = useMemo(
    () => LINES.map(([kind, name, tone]) => ({ name, tone, ...curve(bars[kind].slice(0, 300)) })),
    [],
  );
  const W = 640;
  const H = 300;
  const y = (v: number) => H - 34 - ((Math.max(-1.5, Math.min(6, v)) + 1.5) / 7.5) * (H - 60);
  return (
    <Card className="b-race">
      <h3>
        <Badge icon={ChartLineUpIcon} />
        Three providers, 300 replies each
      </h3>
      <p>Odds that it is not the promised model. Gold stays low, the others climb.</p>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="The promised model stays near 1 to 1. The older model crosses the alarm at once and the 8-bit copy later.">
        <line className="race-alarm" x1="0" x2={W} y1={y(3)} y2={y(3)} />
        <text x="0" y={y(3) - 9}>
          Alarm, 1,000 to 1
        </text>
        {lines.map((l, i) => (
          <motion.path
            key={l.name}
            data-tone={l.tone}
            d={l.odds.map((v, j) => `${j ? "L" : "M"}${((j / 299) * W).toFixed(1)} ${y(v).toFixed(1)}`).join("")}
            initial={still ? false : { pathLength: 0 }}
            whileInView={{ pathLength: 1 }}
            viewport={{ once: true, margin: "0px 0px -20% 0px" }}
            transition={{ duration: 2.6, ease: "easeInOut", delay: i * 0.15 }}
          />
        ))}
        <text x="0" y={H - 6}>
          Reply 1
        </text>
        <text x={W} y={H - 6} textAnchor="end">
          Reply 300
        </text>
      </svg>
      <ul className="legend">
        {lines.map((l) => (
          <li key={l.name} data-tone={l.tone}>
            {l.name}
          </li>
        ))}
      </ul>
    </Card>
  );
}

/** One dot for every honest run. */
function Honest() {
  const [mode, setMode] = useState<"nikasha" | "simple">("nikasha");
  const ref = useRef<HTMLCanvasElement>(null);
  const seen = useInView(ref, { once: true, margin: "0px 0px -15% 0px" });
  const flagged = mode === "nikasha" ? wrong("false_alarms") : wrong("simple_check");
  const order = useMemo(() => {
    let s = 2027;
    const next = () => (s = (s * 16807) % 2147483647) / 2147483647;
    return Array.from({ length: runs }, (_, i) => [next(), i] as const)
      .sort((a, b) => a[0] - b[0])
      .map((x) => x[1]);
  }, []);
  useEffect(() => {
    const c = ref.current!;
    const red = new Set(order.slice(0, flagged));
    let frame = 0;
    let begun = 0;
    const draw = (t: number) => {
      const scale = Math.min(devicePixelRatio || 1, 2);
      const w = (c.width = Math.round(c.clientWidth * scale));
      const h = (c.height = Math.round(c.clientHeight * scale));
      const cols = Math.ceil(Math.sqrt((runs * w) / h));
      const gap = w / cols;
      const ctx = c.getContext("2d")!;
      const css = getComputedStyle(c);
      const [gold, bad] = [css.getPropertyValue("--gold"), css.getPropertyValue("--bad")];
      for (let i = 0; i < runs; i++) {
        const col = i % cols;
        const row = Math.floor(i / cols);
        const p = Math.max(0, Math.min(1, t * 1.8 - (col + row) / (cols + runs / cols)));
        if (!p) continue;
        const hit = red.has(i);
        ctx.fillStyle = hit ? bad : gold;
        ctx.globalAlpha = p * (hit ? 1 : 0.62 + ((i * 37) % 17) / 45);
        ctx.beginPath();
        ctx.arc((col + 0.5) * gap, (row + 0.5) * gap, gap * (hit ? 0.48 : 0.34) * p, 0, 7);
        ctx.fill();
      }
    };
    const tick = (at: number) => {
      begun ||= at;
      const t = Math.min(1, (at - begun) / 1100);
      draw(t);
      if (t < 1) frame = requestAnimationFrame(tick);
    };
    if (still) draw(1);
    else if (seen) frame = requestAnimationFrame(tick);
    const themes = new MutationObserver(() => draw(1));
    themes.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    const watch = new ResizeObserver(() => seen && begun && draw(1));
    watch.observe(c);
    return () => {
      cancelAnimationFrame(frame);
      watch.disconnect();
      themes.disconnect();
    };
  }, [order, flagged, seen]);
  return (
    <Card className="b-honest">
      <h3>
        <Badge icon={ShieldCheckIcon} />
        {flagged} false alarms in {runs.toLocaleString("en-US")} honest runs
      </h3>
      <Tabs
        label="Which check"
        value={mode}
        onPick={setMode}
        tabs={[
          { id: "nikasha", name: "Nikasha", icon: ShieldCheckIcon },
          { id: "simple", name: "Simple check", icon: WarningIcon },
        ]}
      />
      <canvas ref={ref} role="img" aria-label={`${flagged} of ${runs} dots are red`} />
      <p>One dot is one honest provider. Red means wrongly accused. The simple check is a z-test repeated after every reply.</p>
    </Card>
  );
}

function Caught() {
  const most = Math.log(1500);
  return (
    <Card className="b-table">
      <h3>
        <Badge icon={ListChecksIcon} />
        Replies needed to catch it
      </h3>
      <motion.ul initial="off" whileInView="on" viewport={{ once: true, margin: "0px 0px -15% 0px" }}>
        {TABLE.map(([I, name, detail, r], i) => {
          const n = r.typical_replies;
          const size = n === null ? 1 : Math.max(0.035, Math.log(n + 0.3) / most);
          return (
            <li key={name + detail} data-missed={n === null}>
              <I className="row-icon" weight="duotone" aria-hidden="true" />
              <span>
                {name} <small>{detail}</small>
              </span>
              <i>
                <motion.b
                  variants={{
                    off: { scaleX: still ? size : 0 },
                    on: { scaleX: size, transition: { duration: 1.1, ease: OUT, delay: i * 0.07 } },
                  }}
                />
              </i>
              <em>{n ?? "Missed"}</em>
            </li>
          );
        })}
      </motion.ul>
    </Card>
  );
}
