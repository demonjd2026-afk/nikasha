/** Shared, mutable scene state. Written by scroll and pointer, read every frame. */
export const stage = {
  intro: 0, // 0..1, the opening move
  words: 0, // 0..1 while the big paragraph passes
  hero: 0, // 0..1 while the hero scrolls away
  steps: 0, // 0..1 through the pinned story
  gone: 0, // 0..1 once the story is over
  end: 0, // 0..1 as the footer arrives
  x: 0, // pointer, -1..1
  y: 0,
  light: false,
  alarm: 0, // set just above 0 to send one shock wave out
};

export const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;
export const ease = (t: number) => {
  const x = clamp(t);
  return x * x * (3 - 2 * x);
};

/** Back to the top of the story. Called whenever the landing page opens. */
export function restage() {
  Object.assign(stage, { words: 0, hero: 0, steps: 0, gone: 0, end: 0 });
}
