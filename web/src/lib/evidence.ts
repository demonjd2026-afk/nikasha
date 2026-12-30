/** The same arithmetic as nikasha/evidence.py, so a browser can check the server. */

export const SHARES = [0.03, 0.1, 0.3, 1];
export const ALARM_LOG10 = 3;
const START_STAKE = 0.5;
const CHANGE_SCALE = 50;

const add = (a: number, b: number): number => {
  if (a === -Infinity) return b;
  if (b === -Infinity) return a;
  const hi = Math.max(a, b);
  return hi + Math.log1p(Math.exp(Math.min(a, b) - hi));
};

const stake = (j: number): number =>
  j === 1
    ? START_STAKE
    : ((1 - START_STAKE) * CHANGE_SCALE) / ((j - 2 + CHANGE_SCALE) * (j - 1 + CHANGE_SCALE));

export class Evidence {
  count = 0;
  log10 = 0;
  peak = 0;
  private bets: number[];
  private refTotal = 0;
  private allowedTotals: number[];
  private allowed: string[];

  constructor(
    private reference: string,
    allowed: string[],
    private suspects: string[],
  ) {
    this.allowed = [...new Set([reference, ...allowed])];
    this.bets = new Array(suspects.length * SHARES.length).fill(-Infinity);
    this.allowedTotals = this.allowed.map(() => 0);
  }

  update(scores: Record<string, number>): number {
    const of = (name: string): number => {
      const v = scores[name];
      if (v === undefined || !Number.isFinite(v)) throw new Error(`no score for ${name}`);
      return v;
    };
    const ref = of(this.reference);
    this.count += 1;
    const fresh = Math.log(stake(this.count)) + this.refTotal;
    let k = 0;
    let total = -Infinity;
    for (const s of this.suspects) {
      const suspect = of(s);
      for (const share of SHARES) {
        const step = add(Math.log1p(-share) + ref, Math.log(share) + suspect);
        const bet = add(this.bets[k]!, fresh) + step;
        this.bets[k++] = bet;
        total = add(total, bet);
      }
    }
    this.refTotal += ref;
    this.allowedTotals = this.allowedTotals.map((t, i) => t + of(this.allowed[i]!));
    const waiting =
      Math.log(((1 - START_STAKE) * CHANGE_SCALE) / (this.count - 1 + CHANGE_SCALE)) +
      this.refTotal;
    const top = add(total - Math.log(this.bets.length), waiting);
    this.log10 = (top - Math.max(...this.allowedTotals)) / Math.LN10;
    this.peak = Math.max(this.peak, this.log10);
    return this.log10;
  }

  get alarm(): boolean {
    return this.peak >= ALARM_LOG10;
  }
}
