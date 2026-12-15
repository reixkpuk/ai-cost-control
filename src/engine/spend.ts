/**
 * From cost items to what finance actually sees: spend lines, some tagged with a use case and some not,
 * plus shadow AI found by the AP and card scan. Then showback: every cent to a use case and a business unit.
 */
import { Rng } from "./rng";
import { allocateCents, toCents, type Cents } from "./money";
import { LAST_ACTUAL_INDEX, MONTHS, isActual, monthIndex } from "./period";
import { BUSINESS_UNITS, SEED, SHADOW, TAGGING, USE_CASES, VENDORS, DIRECT_USE_CASES, type CategoryId, type UseCaseId } from "./masterdata";
import type { CostItem, UsageRow } from "./generate";

export type Source = (typeof VENDORS)[number]["source"];
export interface SpendLine {
  lineId: string;
  month: string;
  source: Source;
  vendor: string;
  category: CategoryId;
  useCase: UseCaseId | null;
  /** Known only for shadow AI (the claimant's business unit). */
  businessUnit: string | null;
  tagged: boolean;
  shadow: boolean;
  amount: Cents;
  note: string;
}

const vendorById = new Map(VENDORS.map((v) => [v.id, v]));
export const sourceOf = (vendor: string): Source => {
  const v = vendorById.get(vendor);
  if (!v) throw new Error(`Unknown vendor ${vendor}`);
  return v.source;
};

/** Share of a source's cost that carries a tag in a month (actual months only). */
export function taggingCoverage(source: Source, month: string): number {
  const p = TAGGING[source];
  const f = Math.min(1, monthIndex(month) / LAST_ACTUAL_INDEX);
  return p.start + (p.end - p.start) * f;
}

/** Actual spend lines: tagged parts per use case, one untagged line per vendor and month, and shadow AI. */
export function buildActualLines(items: readonly CostItem[]): SpendLine[] {
  const rng = new Rng(SEED + 7);
  const lines: SpendLine[] = [];
  let seq = 0;
  const id = () => `L${String(++seq).padStart(6, "0")}`;
  for (const month of MONTHS.filter(isActual)) {
    const untagged = new Map<string, { amount: Cents; category: CategoryId }>();
    for (const it of items.filter((i) => i.month === month)) {
      const source = sourceOf(it.vendor);
      const cov = Math.min(1, Math.max(0, taggingCoverage(source, month) + (TAGGING[source].start < 1 ? rng.normal(0, 0.03) : 0)));
      const tagged = Math.round(it.amount * cov);
      if (tagged !== 0)
        lines.push({ lineId: id(), month, source, vendor: it.vendor, category: it.category, useCase: it.useCase, businessUnit: null, tagged: true, shadow: false, amount: tagged, note: it.note });
      const rest = it.amount - tagged;
      if (rest !== 0) {
        const u = untagged.get(it.vendor) ?? { amount: 0, category: it.category };
        u.amount += rest;
        untagged.set(it.vendor, u);
      }
    }
    for (const [vendor, u] of untagged)
      lines.push({ lineId: id(), month, source: sourceOf(vendor), vendor, category: u.category, useCase: null, businessUnit: null, tagged: false, shadow: false, amount: u.amount, note: "Untagged usage on invoice" });
    // Shadow AI: small subscriptions on cards and expense claims, by the claimant's business unit.
    const t = monthIndex(month);
    const level = SHADOW.start * Math.pow(1 + SHADOW.growth, t) * (month >= SHADOW.policy ? SHADOW.afterPolicy : 1);
    for (const bu of BUSINESS_UNITS) {
      const amount = toCents(level * (bu.employees / 20_000) * Math.max(0.3, 1 + rng.normal(0, 0.25)));
      if (amount > 0)
        lines.push({ lineId: id(), month, source: "EXPENSES", vendor: "V-SH", category: "SHADOW", useCase: null, businessUnit: bu.id, tagged: false, shadow: true, amount, note: "AI subscriptions found by AP and card scan" });
    }
  }
  return lines;
}

/** Forecast lines: the forecast is made per use case, so every line is "tagged". Shadow AI is held at the last actual month. */
export function buildForecastLines(items: readonly CostItem[], actual: readonly SpendLine[]): SpendLine[] {
  const lines: SpendLine[] = [];
  let seq = 0;
  const last = MONTHS[LAST_ACTUAL_INDEX]!;
  const shadowLast = actual.filter((l) => l.shadow && l.month === last);
  for (const month of MONTHS.filter((m) => !isActual(m))) {
    for (const it of items.filter((i) => i.month === month))
      lines.push({ lineId: `F${String(++seq).padStart(6, "0")}`, month, source: sourceOf(it.vendor), vendor: it.vendor, category: it.category, useCase: it.useCase, businessUnit: null, tagged: true, shadow: false, amount: it.amount, note: it.note });
    for (const s of shadowLast) lines.push({ ...s, lineId: `F${String(++seq).padStart(6, "0")}`, month, note: "Shadow AI held at last actual month" });
  }
  return lines;
}

// ---------------------------------------------------------------- showback
export type Layer = "Tagged" | "Untagged, allocated by rule" | "Shared platform" | "Shadow AI";
export interface ShowbackRow {
  month: string;
  /** A use case, or "SHADOW" for shadow AI. */
  useCase: UseCaseId | "SHADOW";
  businessUnit: string;
  layer: Layer;
  amount: Cents;
}

const UC_IDS = USE_CASES.map((u) => u.id);
const ucById = new Map(USE_CASES.map((u) => [u.id, u]));

/**
 * Showback for one set of lines (one month at a time):
 * 1. tagged lines go to their use case; 2. untagged lines follow the tagged split of the same vendor and month;
 * 3. the shared platform (UC-PLAT) goes to the direct use cases by token share;
 * 4. each use case goes to its business unit; the knowledge assistant by employees; shadow AI to the claimant's unit.
 */
export function showback(lines: readonly SpendLine[], usage: readonly UsageRow[]): ShowbackRow[] {
  const out: ShowbackRow[] = [];
  const months = [...new Set(lines.map((l) => l.month))].sort();
  for (const month of months) {
    const ml = lines.filter((l) => l.month === month);
    // pools[uc][layer]
    const pools = new Map<UseCaseId, Map<Layer, Cents>>(UC_IDS.map((u) => [u, new Map()]));
    const addPool = (uc: UseCaseId, layer: Layer, c: Cents) => {
      const p = pools.get(uc)!;
      p.set(layer, (p.get(layer) ?? 0) + c);
    };
    for (const l of ml) if (l.tagged && l.useCase) addPool(l.useCase, "Tagged", l.amount);
    for (const l of ml.filter((x) => !x.tagged && !x.shadow)) {
      const weights = UC_IDS.map((u) => ml.filter((x) => x.tagged && x.vendor === l.vendor && x.useCase === u).reduce((a, x) => a + x.amount, 0));
      allocateCents(l.amount, weights).forEach((c, i) => c !== 0 && addPool(UC_IDS[i]!, "Untagged, allocated by rule", c));
    }
    // shared platform by token share; fraud models use no tokens and so carry none of it (disclosed)
    const plat = pools.get("UC-PLAT")!;
    const platTotal = [...plat.values()].reduce((a, b) => a + b, 0);
    pools.set("UC-PLAT", new Map());
    const tokenW = DIRECT_USE_CASES.map((u) => usage.filter((x) => x.month === month && x.useCase === u).reduce((a, x) => a + x.tokensM, 0));
    allocateCents(platTotal, tokenW).forEach((c, i) => c !== 0 && addPool(DIRECT_USE_CASES[i]!, "Shared platform", c));
    for (const [uc, layers] of pools) {
      const def = ucById.get(uc)!;
      for (const [layer, amount] of layers) {
        if (amount === 0) continue;
        if (def.businessUnit) out.push({ month, useCase: uc, businessUnit: def.businessUnit, layer, amount });
        else
          allocateCents(amount, BUSINESS_UNITS.map((b) => b.employees)).forEach((c, i) => {
            if (c !== 0) out.push({ month, useCase: uc, businessUnit: BUSINESS_UNITS[i]!.id, layer, amount: c });
          });
      }
    }
    for (const l of ml.filter((x) => x.shadow)) out.push({ month, useCase: "SHADOW", businessUnit: l.businessUnit!, layer: "Shadow AI", amount: l.amount });
  }
  return out;
}
