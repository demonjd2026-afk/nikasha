/**
 * The touchstone. Four identical-looking gold bars, one per provider. Rubbing a
 * bar feeds recorded replies, one by one, to the real evidence calculation, and
 * the streak loses its gold as the odds against the promised model rise.
 */
import {
  type KeyboardEvent,
  type PointerEvent as ReactPointer,
  type RefObject,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import { ArrowCounterClockwiseIcon, SealCheckIcon, StorefrontIcon, WarningOctagonIcon } from "@phosphor-icons/react";
import { motion, useSpring } from "motion/react";
import recorded from "../data/stone.json";
import { ALARM_LOG10, Evidence } from "../lib/evidence";
import { odds } from "../lib/format";
import { still } from "../lib/motion";

type Kind = keyof typeof recorded.bars;

const TRUTH: Record<Kind, string> = {
  genuine: "It was the promised model.",
  int8: "It was an 8-bit compressed copy.",
  int4: "It was a 4-bit compressed copy.",
  older: "It was an older, cheaper model.",
};
const REPLIES = 300; // replies in one full rub
const LANES = ["A", "B", "C", "D"];
const GOLD = [250, 184, 46] as const;
const DULL = [134, 134, 142] as const;

interface Lane {
  kind: Kind;
  curve: number[]; // log10 odds after each reply
  caught: number | null;
}

function shuffled<T>(items: T[]): T[] {
  const a = [...items];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j]!, a[i]!];
  }
  return a;
}

function makeLanes(): Lane[] {
  const { bank, versions, bars } = recorded;
  return shuffled(Object.keys(bars) as Kind[]).map((kind) => {
    const ev = new Evidence(bank.reference, bank.allowed, Object.keys(bank.suspects));
    let caught: number | null = null;
    const curve = bars[kind].slice(0, REPLIES).map((row, i) => {
      const o = ev.update(Object.fromEntries(versions.map((v, k) => [v, row[k]!])));
      if (caught === null && o >= ALARM_LOG10) caught = i + 1;
      return o;
    });
    return { kind, curve, caught };
  });
}

/** Grain left by metal on stone: long scratches broken up by fine pits. */
function grain(w: number, h: number, from: number): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const ctx = c.getContext("2d")!;
  const img = ctx.createImageData(w, h);
  for (let y = 0; y < h; y++) {
    const edge = 1 - Math.abs((y / (h - 1)) * 2 - 1) ** 4;
    let a = Math.random();
    let b = Math.random();
    const run = 26 + Math.random() * 60;
    for (let x = 0; x < w; x++) {
      const t = (x % run) / run;
      if (t < 1 / run) {
        a = b;
        b = Math.random();
      }
      const scratch = a + (b - a) * t;
      const lead = Math.min(1, 0.35 + Math.max(0, x - from) / 40);
      const v = edge * lead * 1.25 - (0.55 * scratch + 0.5 * Math.random());
      const p = (y * w + x) * 4;
      img.data[p] = img.data[p + 1] = img.data[p + 2] = 255;
      img.data[p + 3] = Math.max(0, Math.min(1, v * 2.6)) * 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

export function Stone() {
  const [lanes, setLanes] = useState(makeLanes);
  const [done, setDone] = useState([0, 0, 0, 0]); // replies rubbed, per lane
  const box = useRef<HTMLDivElement>(null);
  const sparks = useRef<HTMLCanvasElement>(null);
  const strike = useSparks(sparks);
  const tiltX = useSpring(0, { stiffness: 120, damping: 18 });
  const tiltY = useSpring(0, { stiffness: 120, damping: 18 });
  const canvas = useRef<HTMLCanvasElement>(null);
  const painted = useRef([0, 0, 0, 0]);
  const doneRef = useRef(done);
  const textures = useRef<HTMLCanvasElement[]>([]);
  const running = useRef(new Map<number, number>());

  const paint = useCallback(
    (lane: number, to: number) => {
      const c = canvas.current;
      const tex = textures.current[lane];
      if (!c || !tex) return;
      const ctx = c.getContext("2d")!;
      const top = Math.round(c.height * laneTop(lane));
      const start = c.width * START;
      const step = (c.width * SPAN) / REPLIES;
      const curve = lanes[lane]!.curve;
      for (let i = painted.current[lane]!; i < to; i++) {
        const x0 = Math.round(start + i * step);
        const x1 = Math.round(start + (i + 1) * step);
        const w = x1 - x0;
        if (w <= 0) continue;
        const k = Math.max(0, Math.min(1, curve[i]! / (ALARM_LOG10 * 1.4)));
        const [r, g, b] = GOLD.map((v, j) => Math.round(v + (DULL[j]! - v) * k));
        ctx.globalCompositeOperation = "source-over";
        ctx.globalAlpha = 0.96 - 0.42 * k;
        ctx.drawImage(tex, x0, 0, w, tex.height, x0, top, w, tex.height);
        ctx.globalAlpha = 1;
        ctx.globalCompositeOperation = "source-atop";
        ctx.fillStyle = `rgb(${r} ${g} ${b})`;
        ctx.fillRect(x0, top, w, tex.height);
      }
      painted.current[lane] = Math.max(painted.current[lane]!, to);
    },
    [lanes],
  );

  const rub = useCallback(
    (lane: number, to: number) => {
      const next = Math.max(doneRef.current[lane]!, Math.min(REPLIES, Math.round(to)));
      if (next === doneRef.current[lane]) return;
      doneRef.current = doneRef.current.map((v, i) => (i === lane ? next : v));
      paint(lane, next);
      strike(START + (next / REPLIES) * SPAN, laneTop(lane) + 0.0625);
      setDone(doneRef.current);
    },
    [paint, strike],
  );

  // Size the drawing surface to the stone, and redraw what was already rubbed.
  useEffect(() => {
    const el = box.current!;
    const fit = () => {
      const c = canvas.current!;
      const scale = Math.min(devicePixelRatio || 1, 2);
      const w = Math.round(el.clientWidth * scale);
      const h = Math.round(el.clientHeight * scale);
      if (!w || !h || (c.width === w && c.height === h && textures.current.length)) return;
      c.width = w;
      c.height = h;
      textures.current = LANES.map(() => grain(w, Math.max(2, Math.round(h * 0.125)), w * START));
      painted.current = [0, 0, 0, 0];
      doneRef.current.forEach((n, lane) => paint(lane, n));
    };
    fit();
    const watch = new ResizeObserver(fit);
    watch.observe(el);
    return () => watch.disconnect();
  }, [paint]);

  useEffect(() => {
    const active = running.current;
    return () => active.forEach((id) => cancelAnimationFrame(id));
  }, []);

  const slide = (lane: number) => {
    cancelAnimationFrame(running.current.get(lane) ?? 0);
    if (still) return rub(lane, REPLIES);
    const from = doneRef.current[lane]!;
    const begun = performance.now();
    const length = 2600 * (1 - from / REPLIES);
    const tick = (now: number) => {
      const t = Math.min(1, (now - begun) / Math.max(1, length));
      rub(lane, from + (REPLIES - from) * (1 - (1 - t) ** 1.7));
      if (t < 1) running.current.set(lane, requestAnimationFrame(tick));
    };
    running.current.set(lane, requestAnimationFrame(tick));
  };

  const drag = useRef<{ lane: number; x: number; from: number; moved: boolean } | null>(null);
  const down = (e: ReactPointer<HTMLButtonElement>, lane: number) => {
    cancelAnimationFrame(running.current.get(lane) ?? 0);
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { lane, x: e.clientX, from: doneRef.current[lane]!, moved: false };
  };
  const move = (e: ReactPointer) => {
    const d = drag.current;
    if (!d) return;
    const dx = e.clientX - d.x;
    if (Math.abs(dx) > 4) d.moved = true;
    if (d.moved) rub(d.lane, d.from + (dx / (box.current!.clientWidth * SPAN)) * REPLIES);
  };
  const up = () => {
    const d = drag.current;
    drag.current = null;
    if (d && !d.moved) slide(d.lane);
  };
  const key = (e: KeyboardEvent, lane: number) => {
    if (e.key === "ArrowRight") rub(lane, doneRef.current[lane]! + 10);
    else if (e.key === "Enter" || e.key === " ") slide(lane);
    else return;
    e.preventDefault();
  };

  const reset = () => {
    running.current.forEach((id) => cancelAnimationFrame(id));
    const c = canvas.current!;
    c.getContext("2d")!.clearRect(0, 0, c.width, c.height);
    painted.current = [0, 0, 0, 0];
    doneRef.current = [0, 0, 0, 0];
    setDone(doneRef.current);
    setLanes(makeLanes());
  };

  return (
    <div className="stone-set">
      <motion.div
        className="stone"
        ref={box}
        style={{ rotateX: tiltX, rotateY: tiltY }}
        onPointerMove={(e) => {
          if (still || e.pointerType !== "mouse") return;
          const r = e.currentTarget.getBoundingClientRect();
          tiltY.set(((e.clientX - r.x) / r.width - 0.5) * 7);
          tiltX.set(((e.clientY - r.y) / r.height - 0.5) * -7);
        }}
        onPointerLeave={() => {
          tiltX.set(0);
          tiltY.set(0);
        }}
      >
        <img src="/art/stone.webp" alt="" draggable={false} />
        <canvas ref={canvas} aria-hidden="true" />
        {lanes.map((_, i) => (
          <button
            key={LANES[i]}
            className="bar"
            style={{
              top: `${(laneTop(i) + 0.0625) * 100}%`,
              left: `${(START + (done[i]! / REPLIES) * SPAN) * 100}%`,
            }}
            onPointerDown={(e) => down(e, i)}
            onPointerMove={move}
            onPointerUp={up}
            onPointerCancel={() => (drag.current = null)}
            onKeyDown={(e) => key(e, i)}
            aria-label={`Rub provider ${LANES[i]}'s bar. ${done[i]} of ${REPLIES} replies checked.`}
          >
            <span>{LANES[i]}</span>
          </button>
        ))}
        <canvas ref={sparks} className="sparks" aria-hidden="true" />
      </motion.div>
      <div className="readouts">
        {lanes.map((lane, i) => (
          <Readout key={LANES[i]} name={LANES[i]!} lane={lane} seen={done[i]!} />
        ))}
      </div>
      <p className="stone-note">
        <span>
          Drag a bar across the stone, or tap it. One full rub checks {REPLIES} recorded replies, right
          here in your browser.
        </span>
        <button className="ghost" onClick={reset} disabled={done.every((n) => n === 0)}>
          <ArrowCounterClockwiseIcon weight="bold" aria-hidden="true" />
          Clean the stone and shuffle
        </button>
      </p>
    </div>
  );
}

const START = 0.1;
const SPAN = 0.8;
const laneTop = (i: number) => 0.1 + i * 0.225;

function Readout({ name, lane, seen }: { name: string; lane: Lane; seen: number }) {
  const caught = lane.caught !== null && seen >= lane.caught;
  const over = seen >= REPLIES;
  const now = seen ? lane.curve[seen - 1]! : 0;
  return (
    <div className="readout" data-state={caught ? "caught" : over && now <= 0.3 ? "clean" : "idle"}>
      <h3>
        {caught ? <WarningOctagonIcon weight="fill" /> : over ? <SealCheckIcon weight="fill" /> : <StorefrontIcon weight="duotone" />}
        Provider {name}
      </h3>
      {!seen && <p>Says it serves Qwen2.5. Rub its bar to find out.</p>}
      {seen > 0 && caught && (
        <p>
          <strong>Not the promised model.</strong> Caught at reply {lane.caught}.{" "}
          {over && TRUTH[lane.kind]}
        </p>
      )}
      {seen > 0 && !caught && (
        <p>
          <strong>
            {now > 0.3 ? "Something looks off." : over ? "No sign of a change." : "Looks right."}
          </strong>{" "}
          {seen} replies, {now > 0.05 ? odds(now) : "no evidence against it"}. {over && TRUTH[lane.kind]}
        </p>
      )}
    </div>
  );
}

interface Spark {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
}

/** Gold filings that fly off while a bar is moving. */
function useSparks(ref: RefObject<HTMLCanvasElement | null>) {
  const live = useRef<Spark[]>([]);
  const frame = useRef(0);
  useEffect(() => () => cancelAnimationFrame(frame.current), []);
  return useCallback(
    (x: number, y: number) => {
      const c = ref.current;
      if (!c || still) return;
      for (let i = 0; i < 4 && live.current.length < 160; i++) {
        live.current.push({
          x: x * c.clientWidth - 40,
          y: y * c.clientHeight + (Math.random() - 0.5) * 26,
          vx: -1 - Math.random() * 3.4,
          vy: -1.8 + Math.random() * 2,
          life: 1,
        });
      }
      if (frame.current) return;
      const tick = () => {
        if (c.width !== c.clientWidth || c.height !== c.clientHeight) {
          c.width = c.clientWidth;
          c.height = c.clientHeight;
        }
        const ctx = c.getContext("2d")!;
        ctx.clearRect(0, 0, c.width, c.height);
        live.current = live.current.filter((s) => (s.life -= 0.026) > 0);
        for (const s of live.current) {
          s.x += s.vx;
          s.y += s.vy;
          s.vy += 0.09;
          ctx.strokeStyle = `rgba(255,${170 + 70 * s.life},${60 + 120 * s.life},${s.life})`;
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.moveTo(s.x, s.y);
          ctx.lineTo(s.x - s.vx * 2.4, s.y - s.vy * 2.4);
          ctx.stroke();
        }
        frame.current = live.current.length ? requestAnimationFrame(tick) : 0;
      };
      frame.current = requestAnimationFrame(tick);
    },
    [ref],
  );
}
