import { type PointerEvent, useEffect, useRef, useState } from "react";

export interface Mark {
  at: number;
  label: string;
}

interface Props {
  values: (number | null)[]; // log10, one per reply
  limit: number; // log10
  limitLabel: string;
  ticks: [number, string][];
  max: number;
  min: number;
  marks?: Mark[];
  hit: number | null;
  describe: (n: number, v: number) => string;
  label: string;
  height: number;
}

const PAD = { left: 78, right: 18, top: 30, bottom: 26 };

export function Chart(p: Props) {
  const box = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(800);
  const [at, setAt] = useState<number | null>(null);
  useEffect(() => {
    const watch = new ResizeObserver(([e]) => setW(Math.max(260, e!.contentRect.width)));
    watch.observe(box.current!);
    return () => watch.disconnect();
  }, []);

  const n = p.values.length;
  const span = Math.max(100, Math.ceil(n / 50) * 50);
  const x = (i: number) => PAD.left + (i / span) * (w - PAD.left - PAD.right);
  const y = (v: number) => {
    const t = (Math.min(p.max, Math.max(p.min, v)) - p.min) / (p.max - p.min);
    return p.height - PAD.bottom - t * (p.height - PAD.top - PAD.bottom);
  };

  let line = "";
  let last: [number, number] | null = null;
  let first: number | null = null;
  p.values.forEach((v, i) => {
    if (v === null) return;
    line += `${line ? "L" : "M"}${x(i + 1).toFixed(1)} ${y(v).toFixed(1)}`;
    first ??= x(i + 1);
    last = [x(i + 1), y(v)];
  });
  const end = last as [number, number] | null;
  first = first as number | null;

  const hover = (e: PointerEvent<SVGSVGElement>) => {
    const left = e.currentTarget.getBoundingClientRect().left;
    const i = Math.round(((e.clientX - left - PAD.left) / (w - PAD.left - PAD.right)) * span);
    setAt(i >= 1 && i <= n ? i : null);
  };
  const seen = at === null ? null : (p.values[at - 1] ?? null);

  return (
    <div className="chart" ref={box}>
      <svg
        width={w}
        height={p.height}
        role="img"
        data-hit={p.hit !== null}
        aria-label={p.label}
        onPointerMove={hover}
        onPointerLeave={() => setAt(null)}
      >
        {p.ticks.map(([v, name]) => (
          <g key={name} className="tick">
            <line x1={PAD.left} x2={w - PAD.right} y1={y(v)} y2={y(v)} />
            <text x={PAD.left - 10} y={y(v) + 4} textAnchor="end">
              {name}
            </text>
          </g>
        ))}
        {[0, 0.25, 0.5, 0.75, 1].map((t) => (
          <text key={t} className="tick-x" x={x(t * span)} y={p.height - 6} textAnchor="middle">
            {Math.round(t * span)}
          </text>
        ))}
        {p.marks?.map((m) => (
          <g key={`${m.at}-${m.label}`} className="mark-line">
            <line x1={x(m.at)} x2={x(m.at)} y1={PAD.top - 8} y2={p.height - PAD.bottom} />
            <text
              x={x(m.at) + (x(m.at) > w * 0.7 ? -6 : 6)}
              y={PAD.top - 12}
              textAnchor={x(m.at) > w * 0.7 ? "end" : "start"}
            >
              {m.label}
            </text>
          </g>
        ))}
        <g className="limit">
          <line x1={PAD.left} x2={w - PAD.right} y1={y(p.limit)} y2={y(p.limit)} />
          <text x={w - PAD.right} y={y(p.limit) - 7} textAnchor="end">
            {p.limitLabel}
          </text>
        </g>
        <defs>
          <linearGradient id="fade" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0" stopColor="currentColor" stopOpacity="0.38" />
            <stop offset="1" stopColor="currentColor" stopOpacity="0" />
          </linearGradient>
        </defs>
        {end && first !== null && (
          <path
            className="area"
            data-hit={p.hit !== null}
            fill="url(#fade)"
            d={`${line}L${end[0].toFixed(1)} ${p.height - PAD.bottom}L${first.toFixed(1)} ${p.height - PAD.bottom}Z`}
          />
        )}
        <path className="line" d={line} data-hit={p.hit !== null} />
        {end && <circle className="end" cx={end[0]} cy={end[1]} r={5} data-hit={p.hit !== null} />}
        {at !== null && seen !== null && (
          <g className="hover">
            <line x1={x(at)} x2={x(at)} y1={PAD.top} y2={p.height - PAD.bottom} />
            <circle cx={x(at)} cy={y(seen)} r={5} />
          </g>
        )}
      </svg>
      {at !== null && seen !== null && (
        <div className="tip" style={{ left: Math.min(w - 170, Math.max(0, x(at) - 80)) }}>
          {p.describe(at, seen)}
        </div>
      )}
    </div>
  );
}
