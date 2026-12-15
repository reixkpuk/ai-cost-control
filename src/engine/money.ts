/** Money is stored as integer cents (minor units x 100) to avoid floating-point drift. */
export type Cents = number;

export const toCents = (amount: number): Cents => Math.round(amount * 100);

/** Format integer cents as a plain decimal string, e.g. -1234 -> "-12.34". */
export function formatCents(c: Cents): string {
  if (!Number.isInteger(c)) throw new Error(`Not integer cents: ${c}`);
  const sign = c < 0 ? "-" : "";
  const abs = Math.abs(c);
  return `${sign}${Math.floor(abs / 100)}.${String(abs % 100).padStart(2, "0")}`;
}

/** Translate local-currency cents to USD cents. `rate` is local currency units per 1 USD. */
export const toUsd = (lc: Cents, rate: number): Cents => Math.round(lc / rate);

export const sum = (xs: readonly number[]): number => xs.reduce((a, b) => a + b, 0);

/**
 * Split integer cents over weights so the parts add up exactly (largest remainder).
 * Zero or negative total weight puts everything on the first part.
 */
export function allocateCents(total: Cents, weights: readonly number[]): Cents[] {
  if (weights.length === 0) throw new Error("allocateCents: no weights");
  const w = weights.map((x) => Math.max(0, x));
  const tw = sum(w);
  if (tw <= 0) return w.map((_, i) => (i === 0 ? total : 0));
  const raw = w.map((x) => (total * x) / tw);
  const out = raw.map((x) => Math.trunc(x));
  let rest = total - sum(out);
  const order = raw.map((x, i) => ({ i, f: Math.abs(x - Math.trunc(x)) })).sort((a, b) => b.f - a.f || a.i - b.i);
  const step = rest >= 0 ? 1 : -1;
  for (let j = 0; rest !== 0; j = (j + 1) % order.length) {
    out[order[j]!.i]! += step;
    rest -= step;
  }
  return out;
}
