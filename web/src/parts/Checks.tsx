import type { Check } from "../lib/verify";

export function Checks({ checks }: { checks: Check[] }) {
  return (
    <ul className="checks" aria-live="polite">
      {checks.map((c) => (
        <li key={c.check} data-ok={c.ok}>
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d={c.ok ? "m5 12.5 4.5 4.5L19 7.5" : "M6.5 6.5l11 11m0-11-11 11"} />
          </svg>
          <strong>{c.check}</strong>
          <span>
            {c.ok ? "" : "Failed. "}
            {c.detail}
          </span>
        </li>
      ))}
    </ul>
  );
}
