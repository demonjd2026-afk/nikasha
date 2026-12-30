import type Lenis from "lenis";
import { stage } from "../three/stage";

export const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
export const SPRING = { type: "spring", stiffness: 220, damping: 26 } as const;
export const OUT = [0.16, 1, 0.3, 1] as const;

export const scroller: { lenis: Lenis | null } = { lenis: null };

export function toSection(id: string) {
  const el = document.getElementById(id);
  if (!el) return;
  if (scroller.lenis) scroller.lenis.scrollTo(el, { duration: 1.4 });
  else el.scrollIntoView();
}

/** Switch theme with a circle of light that opens from the button. */
export function setTheme(dark: boolean, from?: DOMRect) {
  const apply = () => {
    document.documentElement.dataset.theme = dark ? "dark" : "light";
    stage.light = !dark;
  };
  try {
    localStorage.setItem("nikasha-theme", dark ? "dark" : "light");
  } catch {
    /* storage is off, the choice lasts until reload */
  }
  if (still || !from || !document.startViewTransition) return apply();
  const x = from.x + from.width / 2;
  const y = from.y + from.height / 2;
  const r = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
  document.startViewTransition(apply).ready.then(() => {
    document.documentElement.animate(
      { clipPath: [`circle(0 at ${x}px ${y}px)`, `circle(${r}px at ${x}px ${y}px)`] },
      { duration: 700, easing: "cubic-bezier(.16,1,.3,1)", pseudoElement: "::view-transition-new(root)" },
    );
  }, () => undefined);
}
