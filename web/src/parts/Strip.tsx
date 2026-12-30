/** The last replies as streaks on the stone: gold for the promised model, dull against it. */
import { useEffect, useRef } from "react";
import type { Point } from "../lib/api";

export function Strip({ steps, alarmAt }: { steps: Point[]; alarmAt: number | null }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current!;
    const draw = () => {
      const scale = Math.min(devicePixelRatio || 1, 2);
      const w = (c.width = Math.round(c.clientWidth * scale));
      const h = (c.height = Math.round(c.clientHeight * scale));
      const ctx = c.getContext("2d")!;
      const gap = 7 * scale;
      const room = Math.floor((w - 24 * scale) / gap);
      steps.slice(-room).forEach((p, i) => {
        if (p.step === null) return;
        // Same number, same look: the reply index seeds its own small irregularities.
        const wobble = ((p.n * 7919) % 97) / 97;
        const bad = Math.max(0, Math.min(1, p.step / 0.4 + 0.08));
        const x = 14 * scale + i * gap;
        ctx.strokeStyle = `rgb(${250 - 118 * bad} ${184 - 50 * bad} ${46 + 98 * bad})`;
        ctx.globalAlpha = 0.95 - 0.35 * bad;
        ctx.lineWidth = (2.6 + wobble * 1.4) * scale;
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.moveTo(x + 4 * scale, h * (0.2 + wobble * 0.12));
        ctx.lineTo(x, h * (0.8 - bad * 0.18 - wobble * 0.1));
        ctx.stroke();
        if (p.n === alarmAt) {
          ctx.globalAlpha = 1;
          ctx.strokeStyle = "#ff5d7a";
          ctx.lineWidth = 2 * scale;
          ctx.strokeRect(x - 4 * scale, h * 0.09, 12 * scale, h * 0.82);
        }
      });
    };
    draw();
    const watch = new ResizeObserver(draw);
    watch.observe(c);
    return () => watch.disconnect();
  }, [steps, alarmAt]);
  return (
    <div className="strip">
      <canvas ref={ref} role="img" aria-label="Recent replies, gold when they fit the promised model" />
      {!steps.length && <p>Each reply leaves a streak: gold if it fits, dull if it doesn't.</p>}
    </div>
  );
}
