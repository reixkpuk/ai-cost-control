/**
 * Builds the whole model once: generator, spend lines, showback, budget, commitment, savings,
 * investment cases, capitalisation, provisions, the agent register and the control checks.
 * The web app calls buildModel() in the browser, so every number on screen equals the CSVs.
 */
import { toCents, type Cents } from "./money";
import { MONTHS, LAST_ACTUAL, isActual, yearOf } from "./period";
import { BENEFITS, BUDGET_FACTORS, CATEGORIES, COMMITMENT, DIRECT_USE_CASES, ENGINEERING, TEAMS, USE_CASES, type CategoryId, type UseCaseId } from "./masterdata";
import { containmentAt, generate, type CostItem, type EngineeringRow, type UsageRow } from "./generate";
import { buildActualLines, buildForecastLines, showback, sourceOf, type ShowbackRow, type SpendLine } from "./spend";
import { INITIATIVES, capitalisation, provisions, savings, transitionCosts, type CapitalisationRow, type ProvisionRow, type SavingRow, type TransitionRow } from "./benefits";
import { CASE_YEARS, INVESTMENT_CASES, type CaseYear } from "./investments";

export interface BudgetRow {
  month: string;
  category: CategoryId;
  amount: Cents;
}
export interface CommitmentRow {
  month: string;
  drawn: Cents;
  cumulative: Cents;
  isActual: boolean;
}
export interface AgentRow {
  id: string;
  name: string;
  useCase: UseCaseId;
  team: string;
  autonomy: "Suggests" | "Acts with approval" | "Acts within guardrails";
  humanInLoop: string;
  month: string;
  tasks: number;
  /** Merged PRs per attempt (coding), containment (service), straight-through rate (documents); null if not measured. */
  successRate: number | null;
  tokenCost: Cents;
}
export interface ControlCheck {
  id: string;
  description: string;
  expected: Cents;
  actual: Cents;
  passed: boolean;
}
export interface Model {
  items: CostItem[];
  usage: UsageRow[];
  engineering: EngineeringRow[];
  /** Actual spend lines (to LAST_ACTUAL) and forecast lines (after). */
  lines: SpendLine[];
  showback: ShowbackRow[];
  budget: BudgetRow[];
  commitment: CommitmentRow[];
  shortfall: Cents;
  savings: SavingRow[];
  transition: TransitionRow[];
  capitalisation: CapitalisationRow[];
  provisions: ProvisionRow[];
  agents: AgentRow[];
  caseActuals: Map<string, CaseYear[]>;
  controls: ControlCheck[];
}

const sumC = <T>(rows: readonly T[], f: (r: T) => number) => rows.reduce((a, r) => a + f(r), 0);

/** The forecast keeps the shortfall provision out of the run rate: it is a one-off charge in the close month. */
export function buildModel(): Model {
  const actualGen = generate({ noise: true });
  const plan = generate({ noise: false });
  // Actual months from the noisy run, forecast months from the plan run (forecast = drivers, no noise).
  // The plan run carries no attrition noise either, so the forecast continues from the plan's driver path.
  const items = [...actualGen.items.filter((i) => isActual(i.month)), ...plan.items.filter((i) => !isActual(i.month))];
  const usage = [...actualGen.usage.filter((u) => isActual(u.month)), ...plan.usage.filter((u) => !isActual(u.month))];
  const engineering = [...actualGen.engineering.filter((e) => isActual(e.month)), ...plan.engineering.filter((e) => !isActual(e.month))];

  const actualLines = buildActualLines(items);
  const forecastLines = buildForecastLines(items, actualLines);

  // Commitment with Model vendor A: drawdown over the contract year, and the expected shortfall.
  const commitMonths = MONTHS.filter((m) => m >= COMMITMENT.from && m <= COMMITMENT.to);
  let cum = 0;
  const commitment: CommitmentRow[] = commitMonths.map((month) => {
    const drawn = sumC(items.filter((i) => i.month === month && i.vendor === COMMITMENT.vendor), (i) => i.amount);
    cum += drawn;
    return { month, drawn, cumulative: cum, isActual: isActual(month) };
  });
  const shortfall = Math.max(0, toCents(COMMITMENT.usd) - cum);
  if (shortfall > 0)
    actualLines.push({
      lineId: "L-PROV-01", month: COMMITMENT.recognisedAt, source: sourceOf(COMMITMENT.vendor), vendor: COMMITMENT.vendor, category: "MODEL_API",
      useCase: "UC-PLAT", businessUnit: null, tagged: true, shadow: false, amount: shortfall,
      note: "Expected commitment shortfall: onerous contract provision (IAS 37.66)",
    });
  const lines = [...actualLines, ...forecastLines];
  const sb = showback(lines, usage);

  // Budget: plan run times the category factor of each year; no budget for shadow AI or the shortfall.
  const budgetMap = new Map<string, Cents>();
  for (const it of plan.items) {
    const k = `${it.month}|${it.category}`;
    budgetMap.set(k, (budgetMap.get(k) ?? 0) + Math.round(it.amount * BUDGET_FACTORS[yearOf(it.month)]![it.category]));
  }
  const budget: BudgetRow[] = [];
  for (const month of MONTHS) for (const c of CATEGORIES) budget.push({ month, category: c.id, amount: budgetMap.get(`${month}|${c.id}`) ?? 0 });

  const sav = savings(engineering, usage);
  const transition = transitionCosts();
  const cap = capitalisation(engineering);
  const prov = provisions(shortfall);
  const agents = agentRegister(engineering, usage);

  // Investment cases: current view per year (actual + forecast; 2028-2029 held at 2027).
  const caseActuals = new Map<string, CaseYear[]>();
  for (const c of INVESTMENT_CASES) {
    const yearsKnown = [2025, 2026, 2027].map((year) => {
      const inYear = (m: string) => yearOf(m) === year;
      // Coding agents: only the engineering cost avoided for the same output counts (baseline cost less actual labour).
      // Headcount cuts beyond the agents' output are delivered by doing less work, not by AI.
      const codeBenefit = sumC(cap.filter((r) => inYear(r.month)), (r) => r.baselineCost - r.labourCost) / 100;
      const benefits = c.useCase === "UC-CODE" ? codeBenefit : sumC(sav.filter((s) => inYear(s.month) && INITIATIVES.find((i) => i.id === s.initiative)!.useCase === c.useCase && INITIATIVES.find((i) => i.id === s.initiative)!.type !== "Soft"), (s) => s.amount) / 100;
      const run = sumC(sb.filter((r) => inYear(r.month) && r.useCase === c.useCase), (r) => r.amount) / 100;
      const tokenCost = sumC(usage.filter((u) => inYear(u.month) && u.useCase === c.useCase), (u) => u.cost) / 100;
      const oneOff = sumC(transition.filter((t) => inYear(t.month) && t.useCase === c.useCase && t.kind !== "Amortisation"), (t) => t.amount) / 100;
      return { year, benefits, tokenCost, otherRunCost: run - tokenCost, oneOff };
    });
    const y27 = yearsKnown[2]!;
    caseActuals.set(c.id, [...yearsKnown, { ...y27, year: 2028, oneOff: 0 }, { ...y27, year: 2029, oneOff: 0 }].filter((y) => (CASE_YEARS as readonly number[]).includes(y.year)));
  }

  const model: Model = { items, usage, engineering, lines, showback: sb, budget, commitment, shortfall, savings: sav, transition, capitalisation: cap, provisions: prov, agents, caseActuals, controls: [] };
  model.controls = controls(model);
  return model;
}

/** The digital workforce: every production agent with an owner, an autonomy level and a cost. */
const AGENT_DEFS: readonly Omit<AgentRow, "month" | "tasks" | "successRate" | "tokenCost">[] = [
  ...TEAMS.map((t) => ({ id: `AG-CODE-${t.id.slice(2)}`, name: `Coding agent, ${t.name}`, useCase: "UC-CODE" as UseCaseId, team: t.id, autonomy: "Acts with approval" as const, humanInLoop: "Every pull request reviewed by a developer" })),
  { id: "AG-CSA-T1", name: "Customer service agent, tier 1", useCase: "UC-CSA", team: "", autonomy: "Acts within guardrails", humanInLoop: "Hands over to a human on low confidence; 2% sampled" },
  { id: "AG-DOC-INV", name: "Invoice extraction agent", useCase: "UC-DOC", team: "", autonomy: "Acts within guardrails", humanInLoop: "Exceptions above 10,000 USD checked" },
  { id: "AG-DOC-CON", name: "Contract review agent", useCase: "UC-DOC", team: "", autonomy: "Suggests", humanInLoop: "Lawyer approves every output" },
  { id: "AG-SALES", name: "Sales email copilot", useCase: "UC-SALES", team: "", autonomy: "Suggests", humanInLoop: "Seller sends every email" },
  { id: "AG-KNOW", name: "Knowledge assistant", useCase: "UC-KNOW", team: "", autonomy: "Suggests", humanInLoop: "Answers cite sources; feedback reviewed weekly" },
];
const DOC_SPLIT: Record<string, number> = { "AG-DOC-INV": 0.7, "AG-DOC-CON": 0.3 };

function agentRegister(engineering: readonly EngineeringRow[], usage: readonly UsageRow[]): AgentRow[] {
  const out: AgentRow[] = [];
  for (const month of MONTHS.filter((m) => m >= ENGINEERING.agentLaunch)) {
    for (const d of AGENT_DEFS) {
      if (d.useCase === "UC-CODE") {
        const e = engineering.find((r) => r.month === month && r.team === d.team)!;
        out.push({ ...d, month, tasks: e.agentAttempts, successRate: e.agentAttempts ? e.agentPrs / e.agentAttempts : 0, tokenCost: e.tokenCost });
      } else {
        const u = usage.find((r) => r.month === month && r.useCase === d.useCase);
        if (!u || u.tasks === 0) continue;
        const share = DOC_SPLIT[d.id] ?? 1;
        const tasks = Math.round(u.tasks * share);
        const tokenCost = d.id === "AG-DOC-CON" ? u.cost - Math.round(u.cost * DOC_SPLIT["AG-DOC-INV"]!) : Math.round(u.cost * share);
        out.push({ ...d, month, tasks, successRate: d.useCase === "UC-CSA" ? containmentAt(month) : d.id === "AG-DOC-INV" ? BENEFITS.docAutomation : null, tokenCost });
      }
    }
  }
  return out;
}

function controls(m: Model): ControlCheck[] {
  const out: ControlCheck[] = [];
  const add = (id: string, description: string, expected: Cents, actual: Cents) => out.push({ id, description, expected, actual, passed: expected === actual });
  add("C1", "Spend lines equal generated cost items plus the shortfall provision", sumC(m.items, (i) => i.amount) + m.shortfall + sumC(m.lines.filter((l) => l.shadow), (l) => l.amount), sumC(m.lines, (l) => l.amount));
  for (const month of MONTHS) {
    const lines = sumC(m.lines.filter((l) => l.month === month), (l) => l.amount);
    const sb = sumC(m.showback.filter((r) => r.month === month), (r) => r.amount);
    if (lines !== sb) add(`C2-${month}`, `Showback equals spend, ${month}`, lines, sb);
  }
  add("C2", "Showback equals spend, every month", sumC(m.lines, (l) => l.amount), sumC(m.showback, (r) => r.amount));
  add("C3", "Shared platform fully allocated (nothing left on UC-PLAT)", 0, sumC(m.showback.filter((r) => r.useCase === "UC-PLAT"), (r) => r.amount));
  const tokenItems = sumC(m.items.filter((i) => i.category === "MODEL_API" && DIRECT_USE_CASES.includes(i.useCase)), (i) => i.amount);
  add("C4", "Token cost in usage equals Model API cost items", tokenItems, sumC(m.usage.filter((u) => u.useCase !== "UC-FRAUD"), (u) => u.cost));
  const codeTokens = sumC(m.items.filter((i) => i.useCase === "UC-CODE" && i.category === "MODEL_API"), (i) => i.amount);
  add("C5", "Coding agent tokens: teams add up to the use case", codeTokens, sumC(m.engineering, (e) => e.tokenCost));
  const agentTokens = sumC(m.agents, (a) => a.tokenCost);
  const usageTokens = sumC(m.usage.filter((u) => u.useCase !== "UC-FRAUD" && u.month >= ENGINEERING.agentLaunch), (u) => u.cost);
  add("C6", "Agent register token cost equals usage token cost (from agent launch)", usageTokens, agentTokens);
  const red = ENGINEERING.redundancy;
  const charged = sumC(m.provisions.filter((p) => p.provision.startsWith("Termination")), (p) => p.charge);
  const paid = sumC(m.provisions.filter((p) => p.provision.startsWith("Termination")), (p) => p.utilised);
  add("C7", "Termination benefits provision charged and fully paid", toCents(red.terminationBenefits) * 2, charged + paid);
  const commitCum = m.commitment.at(-1)?.cumulative ?? 0;
  add("C8", "Commitment: drawdown plus shortfall equals the commitment", toCents(COMMITMENT.usd), commitCum + m.shortfall);
  return out;
}

// ---------------------------------------------------------------- helpers used by pages and CSVs
export const useCaseName = (id: string) => (id === "SHADOW" ? "Shadow AI" : USE_CASES.find((u) => u.id === id)?.name ?? id);
export const categoryName = (id: string) => CATEGORIES.find((c) => c.id === id)?.name ?? id;
export const inYear = (month: string, year: number, ytd = false) => yearOf(month) === year && (!ytd || month <= LAST_ACTUAL);
export const totalSpend = (m: Model, pred: (l: SpendLine) => boolean) => sumC(m.lines.filter(pred), (l) => l.amount);
export { sumC };
