/** Pieces of the live test dashboard. */
import {
  ArrowsInIcon,
  ArrowsInSimpleIcon,
  ClockCounterClockwiseIcon,
  EyeSlashIcon,
  type Icon,
  ScissorsIcon,
  SealCheckIcon,
  ThermometerColdIcon,
} from "@phosphor-icons/react";
import { motion, useSpring, useTransform } from "motion/react";
import { type ReactNode, useEffect } from "react";
import { still } from "../lib/motion";
import { Card } from "./ui";

export const CHOICE_ICONS: Record<string, Icon> = {
  genuine: SealCheckIcon,
  int8: ArrowsInSimpleIcon,
  int4: ArrowsInIcon,
  older: ClockCounterClockwiseIcon,
  prune: ScissorsIcon,
  "hidden prompt": EyeSlashIcon,
  "temp 0.8": ThermometerColdIcon,
};

/** Odds on a dial: half way round is the alarm. */
export function Gauge({ value, caught }: { value: number; caught: boolean }) {
  const goal = Math.max(0, Math.min(1, value / 6));
  const turn = useSpring(goal, { stiffness: 70, damping: 17 });
  useEffect(() => {
    if (still) turn.jump(goal);
    else turn.set(goal);
  }, [goal, turn]);
  const angle = useTransform(turn, [0, 1], [-120, 120]);
  const arc = "M43.700 152.500a75 75 0 1 1 112.600 0";
  return (
    <svg className="gauge" viewBox="0 0 200 172" data-caught={caught} aria-hidden="true">
      <defs>
        <linearGradient id="gauge-gold" x1="0" x2="1">
          <stop offset="0" stopColor="#8a6420" />
          <stop offset="1" stopColor="#ffeebe" />
        </linearGradient>
        <linearGradient id="gauge-bad" x1="0" x2="1">
          <stop offset="0" stopColor="#ffc2cf" />
          <stop offset="1" stopColor="#ffffff" />
        </linearGradient>
      </defs>
      {Array.from({ length: 25 }, (_, i) => {
        const a = ((-120 + i * 10 - 90) * Math.PI) / 180;
        const long = i % 4 === 0;
        const r = long ? 84 : 86;
        return (
          <line
            key={i}
            x1={100 + Math.cos(a) * r}
            y1={102 + Math.sin(a) * r}
            x2={100 + Math.cos(a) * 91}
            y2={102 + Math.sin(a) * 91}
            data-past={i / 24 <= goal}
            data-alarm={i === 12}
          />
        );
      })}
      <path d={arc} />
      <motion.path d={arc} className="gauge-fill" style={{ pathLength: turn }} />
      <motion.g style={{ rotate: angle, transformOrigin: "100px 102px", transformBox: "view-box" }}>
        <path className="gauge-needle" d="M97 102 100 42l3 60z" />
      </motion.g>
      <circle cx="100" cy="102" r="9" className="gauge-hub" />
    </svg>
  );
}

function Spark({ values, bad }: { values: number[]; bad: boolean }) {
  if (values.length < 2) return <svg className="spark" viewBox="0 0 120 34" aria-hidden="true" />;
  const lo = Math.min(...values);
  const span = Math.max(...values) - lo || 1;
  const at = values.map(
    (v, i) => `${((i / (values.length - 1)) * 120).toFixed(1)} ${(31 - ((v - lo) / span) * 28).toFixed(1)}`,
  );
  return (
    <svg className="spark" viewBox="0 0 120 34" preserveAspectRatio="none" data-bad={bad} aria-hidden="true">
      <path className="spark-area" d={`M0 34L${at.join("L")}L120 34Z`} />
      <path className="spark-line" d={`M${at.join("L")}`} />
    </svg>
  );
}

export function Kpi(p: {
  icon: Icon;
  name: string;
  value: ReactNode;
  note: ReactNode;
  spark?: number[];
  bad?: boolean;
}) {
  return (
    <Card className="kpi" data-bad={p.bad}>
      <h3>
        <Badge icon={p.icon} />
        {p.name}
      </h3>
      <strong>{p.value}</strong>
      <span>{p.note}</span>
      {p.spark && <Spark values={p.spark} bad={Boolean(p.bad)} />}
    </Card>
  );
}

export function Badge({ icon: I }: { icon: Icon }) {
  return (
    <span className="badge" aria-hidden="true">
      <I weight="duotone" />
    </span>
  );
}
