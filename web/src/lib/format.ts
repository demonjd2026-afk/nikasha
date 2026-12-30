/** log10 odds as words a person can read: 3.2 -> "1,600 to 1". */
export function odds(log10: number): string {
  if (log10 <= 0) return "no evidence";
  if (log10 >= 9) return "over a billion to 1";
  if (log10 >= 6) return `${Math.round(10 ** (log10 - 6)).toLocaleString("en-IN")} million to 1`;
  const v = 10 ** log10;
  const step = 10 ** Math.max(0, Math.floor(log10) - 1);
  return `${(Math.round(v / step) * step).toLocaleString("en-US")} to 1`;
}

export const short = (hex: string): string => `${hex.slice(0, 8)}…${hex.slice(-6)}`;
