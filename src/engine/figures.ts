/**
 * Derived figures for the pages, the README and the case study. Plain functions over the model,
 * so every number shown anywhere comes from one place and is covered by tests.
 */
import type { Cents } from "./money";
import { LAST_ACTUAL, MONTHS, isActual, yearOf } from "./period";
import { BUSINESS_UNITS, CATEGORIES, COMMITMENT, ENGINEERING, USE_CASES, type CategoryId } from "./masterdata";
import { INITIATIVES, START_FTE, type SavingStatus, type SavingType } from "./benefits";
import { sumC, type Model } from "./model";

export type YearScope = { year: number; ytd?: boolean };
const inScope = (month: string, s: YearScope) => yearOf(month) === s.year && (!s.ytd || month <= LAST_ACTUAL);
/** A month predicate: the monthly tables for Power BI use the same functions one month at a time. */
export type MonthFilter = (month: string) => boolean;
const toFilter = (s: YearScope | MonthFilter): MonthFilter => (typeof s === "function" ? s : (mo) => inScope(mo, s));

// ---------------------------------------------------------------- spend
export const spendInMonth = (m: Model, month: string) => sumC(m.lines.filter((l) => l.month === month), (l) => l.amount);
export const budgetInMonth = (m: Model, month: string) => sumC(m.budget.filter((b) => b.month === month), (b) => b.amount);
export const spend = (m: Model, s: YearScope) => sumC(m.lines.filter((l) => inScope(l.month, s)), (l) => l.amount);
export const budget = (m: Model, s: YearScope) => sumC(m.budget.filter((b) => inScope(b.month, s)), (b) => b.amount);
export const spendByCategory = (m: Model, month: string, c: CategoryId) => sumC(m.lines.filter((l) => l.month === month && l.category === c), (l) => l.amount);
export const spendByCategoryYear = (m: Model, s: YearScope, c: CategoryId) => sumC(m.lines.filter((l) => inScope(l.month, s) && l.category === c), (l) => l.amount);
export const budgetByCategoryYear = (m: Model, s: YearScope, c: CategoryId) => sumC(m.budget.filter((b) => inScope(b.month, s) && b.category === c), (b) => b.amount);

/** Share of non-shadow spend that carries a use-case tag (actual months). */
export function tagCoverage(m: Model, month: string): number {
  const l = m.lines.filter((x) => x.month === month && !x.shadow && x.lineId !== "L-PROV-01");
  const all = sumC(l, (x) => x.amount);
  return all ? sumC(l.filter((x) => x.tagged), (x) => x.amount) / all : 0;
}
export const untaggedInMonth = (m: Model, month: string) => sumC(m.lines.filter((x) => x.month === month && !x.tagged && !x.shadow), (x) => x.amount);
export const shadowInMonth = (m: Model, month: string) => sumC(m.lines.filter((x) => x.month === month && x.shadow), (x) => x.amount);

export interface UseCaseShowback {
  useCase: string;
  tagged: Cents;
  byRule: Cents;
  platform: Cents;
  shadow: Cents;
  total: Cents;
}
export function showbackByUseCase(m: Model, s: YearScope): UseCaseShowback[] {
  const ids = [...USE_CASES.filter((u) => u.id !== "UC-PLAT").map((u) => u.id as string), "SHADOW"];
  return ids.map((id) => {
    const r = m.showback.filter((x) => inScope(x.month, s) && x.useCase === id);
    const by = (layer: string) => sumC(r.filter((x) => x.layer === layer), (x) => x.amount);
    return { useCase: id, tagged: by("Tagged"), byRule: by("Untagged, allocated by rule"), platform: by("Shared platform"), shadow: by("Shadow AI"), total: sumC(r, (x) => x.amount) };
  });
}
export const showbackByBu = (m: Model, s: YearScope) =>
  BUSINESS_UNITS.map((b) => ({ businessUnit: b.id, name: b.name, employees: b.employees, total: sumC(m.showback.filter((x) => inScope(x.month, s) && x.businessUnit === b.id), (x) => x.amount) }));

/** Fully allocated cost of a use case in a month (its own cost, its share of untagged and of the shared platform). */
export const useCaseCost = (m: Model, month: string, useCase: string) => sumC(m.showback.filter((x) => x.month === month && x.useCase === useCase), (x) => x.amount);

// ---------------------------------------------------------------- unit economics
export function tokenEconomics(m: Model, month: string) {
  const u = m.usage.filter((x) => x.month === month && x.useCase !== "UC-FRAUD");
  const tokensM = u.reduce((a, x) => a + x.tokensM, 0);
  const cost = sumC(u, (x) => x.cost);
  return { tokensB: tokensM / 1000, cost, pricePerM: tokensM ? cost / 100 / tokensM : 0 };
}

export interface UnitCost {
  useCase: string;
  unit: string;
  tasks: number;
  costPerTask: number;
  alternative: number | null;
  alternativeLabel: string;
}
/** Fully allocated AI cost per unit of work, against what the same unit costs without AI. */
export function unitCosts(m: Model, month: string): UnitCost[] {
  const eng = engineeringMonth(m, month);
  const out: UnitCost[] = [];
  for (const u of USE_CASES.filter((x) => x.id !== "UC-PLAT")) {
    const usage = m.usage.find((x) => x.month === month && x.useCase === u.id);
    const cost = useCaseCost(m, month, u.id) / 100;
    if (u.id === "UC-CODE") {
      out.push({ useCase: u.id, unit: "merged pull request", tasks: eng.agentPrs, costPerTask: eng.agentPrCost.total, alternative: eng.humanPrCost, alternativeLabel: "Developer-written pull request" });
      continue;
    }
    const tasks = usage?.tasks ?? 0;
    const alt = u.id === "UC-CSA" ? 3.2 : u.id === "UC-DOC" ? 2.8 : null;
    out.push({ useCase: u.id, unit: u.unit, tasks, costPerTask: tasks ? cost / tasks : 0, alternative: alt, alternativeLabel: u.id === "UC-CSA" ? "BPO contact centre, per contact" : u.id === "UC-DOC" ? "Manual processing, per document" : "No measured alternative" });
  }
  return out;
}

// ---------------------------------------------------------------- engineering
export function engineeringMonth(m: Model, month: string) {
  const r = m.engineering.filter((e) => e.month === month);
  const s = (f: (e: (typeof r)[number]) => number) => r.reduce((a, e) => a + f(e), 0);
  const fte = s((e) => e.internalFte + e.contractorFte);
  const labour = s((e) => e.labourCost) / 100;
  const hourly = fte ? labour / fte / ENGINEERING.hoursPerFteMonth : 0;
  const agentPrs = s((e) => e.agentPrs);
  const humanPrs = s((e) => e.humanPrs);
  const reviewHours = s((e) => e.reviewHours);
  const reworkHours = s((e) => e.reworkHours);
  const tokens = s((e) => e.tokenCost) / 100;
  const platformVar = s((e) => e.agentPlatformCost) / 100;
  const platform = month >= ENGINEERING.agentLaunch ? platformVar + ENGINEERING.agentPlatformFixed : 0;
  const baselineFte = s((e) => e.baselineFte);
  const per = (x: number) => (agentPrs ? x / agentPrs : 0);
  return {
    month, fte, internalFte: s((e) => e.internalFte), contractorFte: s((e) => e.contractorFte),
    attritionFte: s((e) => e.attritionFte), redundancyFte: s((e) => e.redundancyFte), releasedContractorFte: s((e) => e.releasedContractorFte),
    agentPrs, humanPrs, attempts: s((e) => e.agentAttempts), reviewHours, reworkHours, labour, hourly, baselineFte,
    agentShare: agentPrs + humanPrs ? agentPrs / (agentPrs + humanPrs) : 0,
    /** Net FTE-equivalent of agent output: merged agent PRs at human productivity, less review and rework time. */
    agentNetFte: baselineFte - fte,
    agentGrossFte: agentPrs / ENGINEERING.humanPrsPerFte,
    reviewFte: (reviewHours + reworkHours) / ENGINEERING.hoursPerFteMonth,
    humanPrCost: fte ? labour / fte / ENGINEERING.humanPrsPerFte : 0,
    agentPrCost: { tokens: per(tokens), platform: per(platform), review: per(reviewHours * hourly), rework: per(reworkHours * hourly), total: per(tokens + platform + (reviewHours + reworkHours) * hourly) },
  };
}

// ---------------------------------------------------------------- savings
export function savingsByInitiative(m: Model, s: YearScope | MonthFilter) {
  const ok = toFilter(s);
  return INITIATIVES.map((i) => ({ ...i, amount: sumC(m.savings.filter((x) => x.initiative === i.id && ok(x.month)), (x) => x.amount) }));
}
export const savingsTotal = (m: Model, s: YearScope, type: SavingType, status?: SavingStatus) =>
  sumC(savingsByInitiative(m, s).filter((i) => i.type === type && (!status || i.status === status)), (i) => i.amount);

/** Engineering cost avoided for the same output: the only engineering benefit credited to agents. */
export const agentAttributable = (m: Model, s: YearScope | MonthFilter) => {
  const ok = toFilter(s);
  return sumC(m.capitalisation.filter((c) => ok(c.month)), (c) => c.baselineCost - c.labourCost);
};

export interface NetBenefit {
  engineeringCuts: Cents;
  attributionAdjustment: Cents;
  otherHard: Cents;
  avoidance: Cents;
  aiSpend: Cents;
  oneOff: Cents;
  net: Cents;
  soft: Cents;
  /** Savings that are cuts in AI spend itself (model routing, seat rightsizing): memo, already in aiSpend. */
  inAiSpend: Cents;
}
/**
 * Net AI benefit, cost view (before IAS 38 capitalisation; the EBITDA effect is on the accounting page): hard savings and cost avoidance, with engineering restated to what agent output explains,
 * less all AI spend and one-off costs (opex and amortisation). Soft savings are shown, never added.
 */
export function netBenefit(m: Model, s: YearScope | MonthFilter): NetBenefit {
  const ok = toFilter(s);
  const sav = savingsByInitiative(m, ok);
  const eng = sav.filter((i) => i.useCase === "UC-CODE");
  const engineeringCuts = sumC(eng.filter((i) => i.type === "Hard"), (i) => i.amount);
  const engAvoid = sumC(eng.filter((i) => i.type === "Cost avoidance" && !i.reducesAiSpend), (i) => i.amount);
  const attributionAdjustment = agentAttributable(m, ok) - engineeringCuts - engAvoid;
  const otherHard = sumC(sav.filter((i) => i.useCase !== "UC-CODE" && i.type === "Hard" && !i.reducesAiSpend), (i) => i.amount);
  // Model routing and seat rightsizing cut AI spend itself: the lower spend already carries them (memo only).
  const avoidance = sumC(sav.filter((i) => i.type === "Cost avoidance" && !i.reducesAiSpend), (i) => i.amount);
  const inAiSpend = sumC(sav.filter((i) => i.reducesAiSpend), (i) => i.amount);
  const aiSpend = sumC(m.lines.filter((l) => ok(l.month)), (l) => l.amount);
  const oneOff = sumC(m.transition.filter((t) => ok(t.month) && t.kind !== "Capex (cash)"), (t) => t.amount);
  const soft = sumC(sav.filter((i) => i.type === "Soft"), (i) => i.amount);
  const net = engineeringCuts + attributionAdjustment + otherHard + avoidance - aiSpend - oneOff;
  return { engineeringCuts, attributionAdjustment, otherHard, avoidance, aiSpend, oneOff, net, soft, inAiSpend };
}

// ---------------------------------------------------------------- commitment and headline
export function commitmentStatus(m: Model) {
  const drawnActual = m.commitment.filter((c) => c.isActual).at(-1)?.cumulative ?? 0;
  const monthsActual = m.commitment.filter((c) => c.isActual).length;
  return { commit: Math.round(COMMITMENT.usd * 100), drawnActual, monthsActual, months: m.commitment.length, forecastEnd: m.commitment.at(-1)?.cumulative ?? 0, shortfall: m.shortfall };
}

export const categoryOrder = CATEGORIES.map((c) => c.id);
export const actualMonths = MONTHS.filter(isActual);
export { START_FTE };
