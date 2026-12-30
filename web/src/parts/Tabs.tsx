import type { Icon } from "@phosphor-icons/react";
import { motion } from "motion/react";
import { type KeyboardEvent, useId, useRef } from "react";
import { SPRING } from "../lib/motion";

export interface Tab<T extends string> {
  id: T;
  name: string;
  icon: Icon;
  alert?: boolean;
}

/** Tabs with a sliding gold plate. Arrow keys move between them. */
export function Tabs<T extends string>(p: {
  tabs: readonly Tab<T>[];
  value: T;
  onPick: (id: T) => void;
  label: string;
  panel?: string;
}) {
  const plate = useId();
  const list = useRef<HTMLDivElement>(null);
  const key = (e: KeyboardEvent, i: number) => {
    const by = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    if (!by) return;
    e.preventDefault();
    const next = (i + by + p.tabs.length) % p.tabs.length;
    p.onPick(p.tabs[next]!.id);
    list.current?.querySelectorAll("button")[next]?.focus();
  };
  return (
    <div className="tabs" role="tablist" aria-label={p.label} ref={list}>
      {p.tabs.map((t, i) => {
        const on = t.id === p.value;
        return (
          <button
            key={t.id}
            role="tab"
            aria-selected={on}
            aria-controls={p.panel}
            tabIndex={on ? 0 : -1}
            onClick={() => p.onPick(t.id)}
            onKeyDown={(e) => key(e, i)}
          >
            {on && <motion.span className="tab-plate" layoutId={plate} transition={SPRING} />}
            <span className="tab-face">
              <t.icon weight={on ? "fill" : "duotone"} aria-hidden="true" />
              {t.name}
              {t.alert && <i aria-label="Alarm" />}
            </span>
          </button>
        );
      })}
    </div>
  );
}
