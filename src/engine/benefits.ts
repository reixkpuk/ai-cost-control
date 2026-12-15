/**
 * Savings register, one-off transition costs, IAS 38 capitalisation effect of agents and provisions.
 * Engineering savings are computed from the engineering model so they tie to headcount.
 */
import { allocateCents, toCents, type Cents } from "./money";
import { MONTHS, yearOf } from "./period";
import { ACCOUNTING, BENEFITS, COMMITMENT, ENGINEERING, TEAMS, type UseCaseId } from "./masterdata";
import { containmentAt, type EngineeringRow, type UsageRow } from "./generate";

export type SavingType = "Hard" | "Cost avoidance" | "Soft";
export type SavingStatus = "Identified" | "Validated" | "Banked";
export interface Initiative {
  id: string;
  name: string;
  useCase: UseCaseId;
  type: SavingType;
  status: SavingStatus;
  owner: string;
  evidence: string;
  /** A cut in AI spend itself: already inside the lower AI spend, so never added again in the net benefit. */
  reducesAiSpend?: boolean;
}
export const INITIATIVES: readonly Initiative[] = [
  { id: "SAV-01", name: "Contractor release, wave 1 (40 FTE, Oct 2025)", useCase: "UC-CODE", type: "Hard", status: "Banked", owner: "VP Engineering", evidence: "Contracts ended; FY2026 budget reduced" },
  { id: "SAV-02", name: "Contractor release, wave 2 (60 FTE, Apr 2026)", useCase: "UC-CODE", type: "Hard", status: "Banked", owner: "VP Engineering", evidence: "Contracts ended; FY2026 forecast and FY2027 budget reduced" },
  { id: "SAV-03", name: "Developer attrition not backfilled", useCase: "UC-CODE", type: "Hard", status: "Banked", owner: "VP Engineering", evidence: "Open positions closed and removed from FY2027 budget" },
  { id: "SAV-04", name: "Contractor release, wave 3 (30 FTE, Apr 2027, planned)", useCase: "UC-CODE", type: "Hard", status: "Validated", owner: "VP Engineering", evidence: "Approved and in the forecast; contracts not yet ended" },
  { id: "SAV-05", name: "Voluntary redundancy, 18 manual QA roles", useCase: "UC-CODE", type: "Hard", status: "Banked", owner: "CIO", evidence: "Leavers from Oct 2026; termination benefits booked Sep 2026" },
  { id: "SAV-06", name: "Developer hires avoided (more output, no new hires)", useCase: "UC-CODE", type: "Cost avoidance", status: "Validated", owner: "VP Engineering", evidence: "Merged PRs above the January 2025 level, measured monthly" },
  { id: "SAV-07", name: "Customer contacts kept out of the BPO contact centre", useCase: "UC-CSA", type: "Hard", status: "Banked", owner: "Head of Customer Operations", evidence: "BPO invoice is billed per contact" },
  { id: "SAV-08", name: "Document processing: temporary staff hours", useCase: "UC-DOC", type: "Hard", status: "Banked", owner: "Head of Finance Shared Services", evidence: "Temporary staff invoices reduced" },
  { id: "SAV-09", name: "Model routing to small models (FinOps, all use cases)", useCase: "UC-PLAT", type: "Cost avoidance", status: "Banked", owner: "Head of AI Platform", evidence: "FY2027 budget built on the routed model mix", reducesAiSpend: true },
  { id: "SAV-10", name: "Coding assistant seat rightsizing", useCase: "UC-CODE", type: "Hard", status: "Banked", owner: "Head of AI Platform", evidence: "Unused seats removed at renewal, June 2026", reducesAiSpend: true },
  { id: "SAV-11", name: "Knowledge assistant: employee time saved", useCase: "UC-KNOW", type: "Soft", status: "Identified", owner: "CIO", evidence: "Survey estimate; no budget line changed" },
];

export interface SavingRow {
  month: string;
  initiative: string;
  amount: Cents;
}

const sumBy = <T>(rows: readonly T[], f: (r: T) => number) => rows.reduce((a, r) => a + f(r), 0);
export const START_FTE = TEAMS.reduce((a, t) => a + t.internal + t.contractors, 0);

export function savings(engineering: readonly EngineeringRow[], usage: readonly UsageRow[]): SavingRow[] {
  const out: SavingRow[] = [];
  for (const month of MONTHS) {
    const y = yearOf(month);
    const iRate = ENGINEERING.internalRate[y]!;
    const cRate = ENGINEERING.contractorRate[y]!;
    const eng = engineering.filter((r) => r.month === month);
    const u = (uc: UseCaseId) => usage.filter((r) => r.month === month && r.useCase === uc);
    const push = (initiative: string, usd: number) => {
      const amount = toCents(usd);
      if (amount !== 0) out.push({ month, initiative, amount });
    };
    for (const r of ENGINEERING.contractorReleases) if (month >= r.month) push(r.initiative, r.fte * cRate);
    push("SAV-03", sumBy(eng, (r) => r.attritionFte) * iRate);
    push("SAV-05", sumBy(eng, (r) => r.redundancyFte) * iRate);
    push("SAV-06", Math.max(0, sumBy(eng, (r) => r.baselineFte) - START_FTE) * iRate);
    push("SAV-07", sumBy(u("UC-CSA"), (r) => r.tasks) * containmentAt(month) * BENEFITS.bpoCostPerContact);
    push("SAV-08", sumBy(u("UC-DOC"), (r) => r.tasks) * BENEFITS.docAutomation * BENEFITS.manualCostPerDocument);
    push("SAV-09", sumBy(usage.filter((r) => r.month === month), (r) => r.costWithoutRouting - r.cost) / 100);
    if (month >= ENGINEERING.seatRightsizing) {
      const devs = sumBy(eng, (r) => r.internalFte + r.contractorFte);
      push("SAV-10", Math.round(devs * ENGINEERING.unusedSeatShare) * ENGINEERING.seatPrice - Math.round(devs * 0.02) * ENGINEERING.seatPrice);
    }
    const know = sumBy(u("UC-KNOW"), (r) => r.tasks) / 900_000;
    push("SAV-11", know * BENEFITS.knowledgeUsers * BENEFITS.knowledgeHoursPerUser * BENEFITS.knowledgeHourlyCost);
  }
  return out;
}

// ---------------------------------------------------------------- transition costs
export type TransitionKind = "One-off opex" | "Capex (cash)" | "Amortisation";
export interface TransitionRow {
  month: string;
  useCase: UseCaseId;
  item: string;
  kind: TransitionKind;
  amount: Cents;
}
/** Builds are internally generated software: capitalised under IAS 38, amortised over 36 months from go-live. */
const BUILDS = [
  { useCase: "UC-CSA" as UseCaseId, item: "Customer service agent build", months: ["2025-05", "2025-06", "2025-07", "2025-08"], usd: 1_600_000, goLive: "2025-09" },
  { useCase: "UC-DOC" as UseCaseId, item: "Document processing build", months: ["2025-02", "2025-03"], usd: 700_000, goLive: "2025-04" },
];
export function transitionCosts(): TransitionRow[] {
  const out: TransitionRow[] = [];
  for (const m of ["2025-04", "2025-05", "2025-06", "2025-07", "2025-08", "2025-09"])
    out.push({ month: m, useCase: "UC-CODE", item: "Coding agent enablement and training", kind: "One-off opex", amount: toCents(100_000) });
  const buildMonths = ["2025-01", "2025-02", "2025-03", "2025-04", "2025-05", "2025-06"];
  allocateCents(toCents(2_000_000), buildMonths.map(() => 1)).forEach((amount, i) =>
    out.push({ month: buildMonths[i]!, useCase: "UC-CODE", item: "Agent platform integration and guardrails build", kind: "Capex (cash)", amount }));
  for (const m of MONTHS.filter((x) => x >= "2025-07")) out.push({ month: m, useCase: "UC-CODE", item: "Agent platform integration and guardrails build: amortisation", kind: "Amortisation", amount: toCents(2_000_000 / 36) });
  const red = ENGINEERING.redundancy;
  out.push({ month: red.offerMonth, useCase: "UC-CODE", item: "Termination benefits, 18 QA roles (IAS 19.165-166)", kind: "One-off opex", amount: toCents(red.terminationBenefits) });
  for (const b of BUILDS) {
    allocateCents(toCents(b.usd), b.months.map(() => 1)).forEach((amount, i) => out.push({ month: b.months[i]!, useCase: b.useCase, item: b.item, kind: "Capex (cash)", amount }));
    const monthly = toCents(b.usd / 36);
    for (const m of MONTHS.filter((x) => x >= b.goLive)) out.push({ month: m, useCase: b.useCase, item: `${b.item}: amortisation`, kind: "Amortisation", amount: monthly });
  }
  return out;
}

// ---------------------------------------------------------------- IAS 38 effect of agents
export interface CapitalisationRow {
  month: string;
  /** Engineering cost without agents for the same merged PRs (baseline FTE at the January 2025 mix). */
  baselineCost: Cents;
  labourCost: Cents;
  agentCost: Cents;
  capitalisedLabour: Cents;
  capitalisedAgent: Cents;
  baselineCapitalised: Cents;
  cashSaving: Cents;
  ebitdaSaving: Cents;
}
export function capitalisation(engineering: readonly EngineeringRow[]): CapitalisationRow[] {
  const internal0 = TEAMS.reduce((a, t) => a + t.internal, 0);
  return MONTHS.map((month) => {
    const y = yearOf(month);
    const eng = engineering.filter((r) => r.month === month);
    const mixRate = (internal0 * ENGINEERING.internalRate[y]! + (START_FTE - internal0) * ENGINEERING.contractorRate[y]!) / START_FTE;
    const baselineCost = toCents(sumBy(eng, (r) => r.baselineFte) * mixRate);
    const labourCost = sumBy(eng, (r) => r.labourCost);
    const agentCost = sumBy(eng, (r) => r.tokenCost + r.agentPlatformCost);
    const s = ACCOUNTING.developmentShare;
    const capitalisedLabour = Math.round(labourCost * s);
    const capitalisedAgent = Math.round(agentCost * s);
    const baselineCapitalised = Math.round(baselineCost * s);
    const cashSaving = baselineCost - labourCost - agentCost;
    const ebitdaSaving = cashSaving - (baselineCapitalised - capitalisedLabour - capitalisedAgent);
    return { month, baselineCost, labourCost, agentCost, capitalisedLabour, capitalisedAgent, baselineCapitalised, cashSaving, ebitdaSaving };
  });
}

// ---------------------------------------------------------------- provisions
export interface ProvisionRow {
  month: string;
  provision: "Termination benefits (IAS 19)" | "Commitment shortfall (IAS 37)";
  opening: Cents;
  charge: Cents;
  utilised: Cents;
  closing: Cents;
}
export function provisions(shortfall: Cents): ProvisionRow[] {
  const out: ProvisionRow[] = [];
  const red = ENGINEERING.redundancy;
  const run = (name: ProvisionRow["provision"], charges: Map<string, Cents>, uses: Map<string, Cents>) => {
    let bal = 0;
    for (const month of MONTHS) {
      const charge = charges.get(month) ?? 0;
      const utilised = uses.get(month) ?? 0;
      if (bal === 0 && charge === 0 && utilised === 0) continue;
      const opening = bal;
      bal = opening + charge - utilised;
      out.push({ month, provision: name, opening, charge, utilised, closing: bal });
    }
  };
  run("Termination benefits (IAS 19)", new Map([[red.offerMonth, toCents(red.terminationBenefits)]]), new Map(red.payments.map(([m, usd]) => [m, toCents(usd)])));
  if (shortfall > 0) run("Commitment shortfall (IAS 37)", new Map([[COMMITMENT.recognisedAt, shortfall]]), new Map([["2027-03", shortfall]]));
  return out;
}
