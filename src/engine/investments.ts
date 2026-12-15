/**
 * AI investment cases: the approved business case against the current view (actuals, forecast, then 2027 held flat),
 * with NPV, IRR and payback, and token-price and adoption scenarios on the years still to come.
 */
import { ACCOUNTING, type UseCaseId } from "./masterdata";

export const CASE_YEARS = [2025, 2026, 2027, 2028, 2029] as const;

export interface CaseYear {
  year: number;
  /** Hard savings and cost avoidance (soft savings never count). */
  benefits: number;
  /** Token cost of the use case, the part that moves with token prices. */
  tokenCost: number;
  /** Rest of the fully allocated AI run cost: seats, platform share, GPU, people. */
  otherRunCost: number;
  /** Builds (cash when built), training and termination benefits. */
  oneOff: number;
}
export interface InvestmentCase {
  id: string;
  name: string;
  useCase: UseCaseId;
  approved: string;
  plan: readonly CaseYear[];
}

/** The business cases as approved (USD). Plans are rounded, as real business cases are. */
export const INVESTMENT_CASES: readonly InvestmentCase[] = [
  {
    id: "INV-CODE", name: "Coding agents programme", useCase: "UC-CODE", approved: "2025-03",
    plan: [
      { year: 2025, benefits: 2_000_000, tokenCost: 100_000, otherRunCost: 1_500_000, oneOff: 2_600_000 },
      { year: 2026, benefits: 20_000_000, tokenCost: 600_000, otherRunCost: 3_500_000, oneOff: 0 },
      { year: 2027, benefits: 32_000_000, tokenCost: 1_200_000, otherRunCost: 4_500_000, oneOff: 0 },
      { year: 2028, benefits: 34_000_000, tokenCost: 1_300_000, otherRunCost: 4_800_000, oneOff: 0 },
      { year: 2029, benefits: 34_000_000, tokenCost: 1_300_000, otherRunCost: 4_800_000, oneOff: 0 },
    ],
  },
  {
    id: "INV-CSA", name: "Customer service agent", useCase: "UC-CSA", approved: "2025-04",
    plan: [
      { year: 2025, benefits: 300_000, tokenCost: 150_000, otherRunCost: 300_000, oneOff: 1_500_000 },
      { year: 2026, benefits: 3_000_000, tokenCost: 1_400_000, otherRunCost: 1_100_000, oneOff: 0 },
      { year: 2027, benefits: 5_000_000, tokenCost: 2_000_000, otherRunCost: 1_400_000, oneOff: 0 },
      { year: 2028, benefits: 5_500_000, tokenCost: 2_000_000, otherRunCost: 1_400_000, oneOff: 0 },
      { year: 2029, benefits: 5_500_000, tokenCost: 2_000_000, otherRunCost: 1_400_000, oneOff: 0 },
    ],
  },
  {
    id: "INV-DOC", name: "Document processing", useCase: "UC-DOC", approved: "2025-01",
    plan: [
      { year: 2025, benefits: 900_000, tokenCost: 100_000, otherRunCost: 300_000, oneOff: 700_000 },
      { year: 2026, benefits: 3_000_000, tokenCost: 150_000, otherRunCost: 500_000, oneOff: 0 },
      { year: 2027, benefits: 3_400_000, tokenCost: 150_000, otherRunCost: 500_000, oneOff: 0 },
      { year: 2028, benefits: 3_400_000, tokenCost: 150_000, otherRunCost: 500_000, oneOff: 0 },
      { year: 2029, benefits: 3_400_000, tokenCost: 150_000, otherRunCost: 500_000, oneOff: 0 },
    ],
  },
];

export const cashFlow = (y: CaseYear) => y.benefits - y.tokenCost - y.otherRunCost - y.oneOff;

/** NPV with year-end discounting, 2025 = year 1. */
export function npv(flows: readonly number[], rate: number = ACCOUNTING.waccRate): number {
  return flows.reduce((a, f, i) => a + f / Math.pow(1 + rate, i + 1), 0);
}

/** IRR by bisection; null when the cash flows never change sign. */
export function irr(flows: readonly number[]): number | null {
  if (!flows.some((f) => f < 0) || !flows.some((f) => f > 0)) return null;
  let lo = -0.99;
  let hi = 100;
  const f = (r: number) => flows.reduce((a, x, i) => a + x / Math.pow(1 + r, i + 1), 0);
  if (f(lo) * f(hi) > 0) return null;
  for (let i = 0; i < 200; i++) {
    const mid = (lo + hi) / 2;
    if (f(lo) * f(mid) <= 0) hi = mid;
    else lo = mid;
  }
  return (lo + hi) / 2;
}

/** Years from 1 January 2025 until cumulative cash turns positive (linear within the year); null if never. */
export function payback(flows: readonly number[]): number | null {
  let cum = 0;
  for (let i = 0; i < flows.length; i++) {
    const prev = cum;
    cum += flows[i]!;
    if (cum >= 0 && (prev < 0 || i === 0)) {
      if (prev >= 0) return 0;
      return i + -prev / flows[i]!;
    }
  }
  return null;
}

export interface ScenarioInput {
  /** Multiplier on token prices for 2027 onwards. */
  tokenPrice: number;
  /** Multiplier on adoption (benefits and token volume) for 2027 onwards. */
  adoption: number;
}
export const BASE_SCENARIO: ScenarioInput = { tokenPrice: 1, adoption: 1 };

/** Apply a scenario to the years not yet closed (2027 onwards). */
export function applyScenario(years: readonly CaseYear[], s: ScenarioInput): CaseYear[] {
  return years.map((y) =>
    y.year < 2027 ? { ...y } : { ...y, benefits: y.benefits * s.adoption, tokenCost: y.tokenCost * s.adoption * s.tokenPrice },
  );
}

export interface CaseMetrics {
  npv: number;
  irr: number | null;
  payback: number | null;
  total: number;
}
export function metrics(years: readonly CaseYear[]): CaseMetrics {
  const flows = years.map(cashFlow);
  return { npv: npv(flows), irr: irr(flows), payback: payback(flows), total: flows.reduce((a, b) => a + b, 0) };
}
