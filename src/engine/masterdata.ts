/**
 * Master data and assumptions for Example Inc, an imagined company. Nothing here is real:
 * vendors are named "Model vendor A" and so on, and every price and volume is invented.
 */
export const COMPANY = {
  name: "Example Inc",
  currency: "USD",
  employees: 20_000,
  framework: "IFRS",
} as const;

export const SEED = 20261215;

// ---------------------------------------------------------------- business units
export interface BusinessUnit {
  id: string;
  name: string;
  employees: number;
}
export const BUSINESS_UNITS: readonly BusinessUnit[] = [
  { id: "BU-CUST", name: "Customer Operations", employees: 6_200 },
  { id: "BU-COMM", name: "Commercial", employees: 3_400 },
  { id: "BU-FIN", name: "Finance Shared Services", employees: 1_900 },
  { id: "BU-RISK", name: "Risk and Compliance", employees: 1_100 },
  { id: "BU-TECH", name: "Technology", employees: 2_900 },
  { id: "BU-CORP", name: "Corporate Functions", employees: 4_500 },
];

// ---------------------------------------------------------------- cost taxonomy
export type CategoryId = "MODEL_API" | "GPU" | "SEATS" | "PLATFORM" | "PEOPLE" | "SHADOW";
export interface Category {
  id: CategoryId;
  name: string;
  /** How the cost behaves; used in the method notes and the taxonomy table. */
  driver: string;
  /** Where the cost is found in the books. */
  source: string;
}
export const CATEGORIES: readonly Category[] = [
  { id: "MODEL_API", name: "Model API usage", driver: "Tokens x price per million tokens", source: "Vendor invoices (usage based)" },
  { id: "GPU", name: "GPU compute", driver: "GPU hours x hourly rate", source: "Cloud bill" },
  { id: "SEATS", name: "AI seat licences", driver: "Seats x price per seat", source: "SaaS accounts payable" },
  { id: "PLATFORM", name: "AI platform and tools", driver: "Fixed subscriptions plus per-task fees", source: "SaaS accounts payable and cloud bill" },
  { id: "PEOPLE", name: "AI platform team", driver: "FTE x loaded monthly cost", source: "Payroll (cost centre mapping)" },
  { id: "SHADOW", name: "Shadow AI", driver: "Unapproved subscriptions found by the AP and card scan", source: "Expense claims and corporate cards" },
];

export interface Vendor {
  id: string;
  name: string;
  category: CategoryId;
  source: "VENDOR_INVOICE" | "CLOUD_BILL" | "SAAS_AP" | "PAYROLL" | "EXPENSES";
}
export const VENDORS: readonly Vendor[] = [
  { id: "V-A", name: "Model vendor A (frontier models)", category: "MODEL_API", source: "VENDOR_INVOICE" },
  { id: "V-B", name: "Model vendor B (small models)", category: "MODEL_API", source: "VENDOR_INVOICE" },
  { id: "V-GPU", name: "Cloud provider (GPU instances)", category: "GPU", source: "CLOUD_BILL" },
  { id: "V-C", name: "Seat vendor C (coding assistant)", category: "SEATS", source: "SAAS_AP" },
  { id: "V-D", name: "Seat vendor D (office copilot)", category: "SEATS", source: "SAAS_AP" },
  { id: "V-P", name: "Platform tools (gateway, vector store, evals, agent sandboxes)", category: "PLATFORM", source: "SAAS_AP" },
  { id: "V-PAY", name: "Payroll: AI platform team", category: "PEOPLE", source: "PAYROLL" },
  { id: "V-SH", name: "Various AI subscriptions (not approved)", category: "SHADOW", source: "EXPENSES" },
];

// ---------------------------------------------------------------- use cases
export type UseCaseId = "UC-CODE" | "UC-CSA" | "UC-DOC" | "UC-SALES" | "UC-KNOW" | "UC-FRAUD" | "UC-PLAT";
export interface UseCase {
  id: UseCaseId;
  name: string;
  owner: string;
  /** Business unit that receives the cost in showback; null = split by rule (see showback). */
  businessUnit: string | null;
  unit: string;
}
export const USE_CASES: readonly UseCase[] = [
  { id: "UC-CODE", name: "Coding agents", owner: "VP Engineering", businessUnit: "BU-TECH", unit: "agent attempt" },
  { id: "UC-CSA", name: "Customer service agent", owner: "Head of Customer Operations", businessUnit: "BU-CUST", unit: "conversation" },
  { id: "UC-DOC", name: "Document processing", owner: "Head of Finance Shared Services", businessUnit: "BU-FIN", unit: "document" },
  { id: "UC-SALES", name: "Sales copilot", owner: "Chief Commercial Officer", businessUnit: "BU-COMM", unit: "request" },
  { id: "UC-KNOW", name: "Knowledge assistant", owner: "CIO", businessUnit: null, unit: "question" },
  { id: "UC-FRAUD", name: "Fraud models", owner: "Chief Risk Officer", businessUnit: "BU-RISK", unit: "GPU hour" },
  { id: "UC-PLAT", name: "Shared AI platform", owner: "Head of AI Platform", businessUnit: null, unit: "" },
];
export const DIRECT_USE_CASES = USE_CASES.filter((u) => u.id !== "UC-PLAT").map((u) => u.id);

// ---------------------------------------------------------------- prices
export type Tier = "FRONTIER" | "SMALL";
/** Blended price per million tokens (input and output, after caching), with the month each price starts. */
export const TOKEN_PRICES: Record<Tier, readonly { from: string; usd: number }[]> = {
  FRONTIER: [
    { from: "2025-01", usd: 10.0 },
    { from: "2025-07", usd: 8.0 },
    { from: "2026-04", usd: 6.4 },
    { from: "2027-04", usd: 5.5 },
  ],
  SMALL: [
    { from: "2025-01", usd: 0.8 },
    { from: "2025-07", usd: 0.6 },
    { from: "2026-04", usd: 0.45 },
    { from: "2027-04", usd: 0.4 },
  ],
};
/** The 2027-04 price cut is the forecast's assumption, announced by neither vendor. */
export const VENDOR_OF_TIER: Record<Tier, string> = { FRONTIER: "V-A", SMALL: "V-B" };

/** Usage-driven use cases: adoption follows a logistic curve, tasks(t) = cap / (1 + exp(-k (t - mid))). */
export interface UsageProfile {
  useCase: UseCaseId;
  cap: number;
  mid: number;
  k: number;
  launch: string;
  tokensPerTaskM: number;
  /** Share of tokens on frontier models before routing, and after model routing is complete. */
  frontierBefore: number;
  frontierAfter: number;
}
export const USAGE_PROFILES: readonly UsageProfile[] = [
  { useCase: "UC-CSA", cap: 420_000, mid: 16, k: 0.32, launch: "2025-09", tokensPerTaskM: 0.08, frontierBefore: 0.8, frontierAfter: 0.4 },
  { useCase: "UC-DOC", cap: 130_000, mid: 12, k: 0.4, launch: "2025-04", tokensPerTaskM: 0.025, frontierBefore: 0.6, frontierAfter: 0.25 },
  { useCase: "UC-SALES", cap: 180_000, mid: 15, k: 0.3, launch: "2025-06", tokensPerTaskM: 0.03, frontierBefore: 0.9, frontierAfter: 0.5 },
  { useCase: "UC-KNOW", cap: 900_000, mid: 10, k: 0.35, launch: "2025-02", tokensPerTaskM: 0.02, frontierBefore: 0.7, frontierAfter: 0.3 },
];
/** Model routing (FinOps): sends simple requests to small models, phased in over six months from March 2026. */
export const ROUTING_START = "2026-03";
export const ROUTING_MONTHS = 6;

// ---------------------------------------------------------------- engineering
export interface Team {
  id: string;
  name: string;
  internal: number;
  contractors: number;
  /** Month index around which the team's agent adoption is at half its ceiling. */
  adoptionMid: number;
}
export const TEAMS: readonly Team[] = [
  { id: "T-PAY", name: "Payments", internal: 95, contractors: 30, adoptionMid: 19 },
  { id: "T-WEB", name: "Web and mobile", internal: 85, contractors: 25, adoptionMid: 17 },
  { id: "T-DATA", name: "Data platform", internal: 80, contractors: 25, adoptionMid: 18 },
  { id: "T-CRM", name: "CRM and sales tools", internal: 75, contractors: 30, adoptionMid: 21 },
  { id: "T-ERP", name: "ERP and finance systems", internal: 70, contractors: 25, adoptionMid: 25 },
  { id: "T-HR", name: "HR systems", internal: 70, contractors: 25, adoptionMid: 23 },
  { id: "T-SEC", name: "Identity and security", internal: 65, contractors: 20, adoptionMid: 26 },
  { id: "T-INT", name: "Integration and APIs", internal: 60, contractors: 20, adoptionMid: 16 },
];
export const ENGINEERING = {
  hoursPerFteMonth: 140,
  humanPrsPerFte: 10,
  /** Loaded cost per FTE and month, by year. */
  internalRate: { 2025: 12_800, 2026: 13_300, 2027: 13_750 } as Record<number, number>,
  contractorRate: { 2025: 15_500, 2026: 15_950, 2027: 16_400 } as Record<number, number>,
  /** Work demand grows 4% a year: the agents absorb growth that would otherwise need hiring. */
  demandGrowth: 0.04,
  agentShareCap: 0.3,
  agentShareK: 0.3,
  agentLaunch: "2025-04",
  tokensPerAttemptM: 14,
  frontierShare: 0.85,
  /** Agent sandboxes and orchestration: fixed fee plus a fee per attempt (vendor V-P). */
  agentPlatformFixed: 18_000,
  agentPlatformPerAttempt: 6,
  /** Internal developers leave at 0.6% a month from October 2025 and are not replaced. */
  attritionFrom: "2025-10",
  attritionMonthly: 0.006,
  contractorReleases: [
    { month: "2025-10", fte: 40, initiative: "SAV-01" },
    { month: "2026-04", fte: 60, initiative: "SAV-02" },
    { month: "2027-04", fte: 30, initiative: "SAV-04" },
  ],
  /** Voluntary redundancy of 18 manual QA roles, offer irrevocable September 2026, leavers from October. */
  redundancy: { offerMonth: "2026-09", leaveMonth: "2026-10", fte: 18, terminationBenefits: 2_100_000, payments: [["2026-10", 900_000], ["2026-11", 800_000], ["2026-12", 400_000]] as [string, number][] },
  seatPrice: 39,
  unusedSeatShare: 0.15,
  seatRightsizing: "2026-06",
} as const;

/** Office copilot seats (vendor D): pilot, then wider rollout; 30 USD a seat. */
export const COPILOT_SEATS: readonly { from: string; seats: number }[] = [
  { from: "2025-01", seats: 500 },
  { from: "2025-05", seats: 2_000 },
  { from: "2025-11", seats: 4_000 },
  { from: "2026-05", seats: 6_000 },
  { from: "2027-03", seats: 7_000 },
];
export const COPILOT_PRICE = 30;

/** AI platform team (payroll), FTE by start month; loaded cost per FTE month. */
export const PLATFORM_TEAM: readonly { from: string; fte: number }[] = [
  { from: "2025-01", fte: 14 },
  { from: "2025-05", fte: 22 },
  { from: "2025-10", fte: 30 },
  { from: "2026-04", fte: 36 },
  { from: "2027-01", fte: 40 },
];
export const PLATFORM_RATE: Record<number, number> = { 2025: 14_500, 2026: 15_000, 2027: 15_500 };
/** Shared platform subscriptions (gateway, vector store, evals, observability), per month. */
export const PLATFORM_FIXED: readonly { from: string; usd: number }[] = [
  { from: "2025-01", usd: 60_000 },
  { from: "2025-07", usd: 140_000 },
  { from: "2026-01", usd: 210_000 },
  { from: "2027-01", usd: 240_000 },
];

/** Fraud models on GPU instances: hours per month and rate. */
export const GPU = { hoursFrom: 18_000, hoursGrowthMonthly: 0.015, rate: 4.2, rateFrom2026: 3.8 } as const;

// ---------------------------------------------------------------- tagging
/** Share of each source's cost that carries a use-case tag; it rises as the tagging policy is enforced. */
export const TAGGING: Record<Vendor["source"], { start: number; end: number }> = {
  VENDOR_INVOICE: { start: 0.45, end: 0.95 },
  CLOUD_BILL: { start: 0.6, end: 0.97 },
  SAAS_AP: { start: 0.4, end: 0.9 },
  PAYROLL: { start: 1, end: 1 },
  EXPENSES: { start: 0, end: 0 },
};

/** Shadow AI found by the monthly AP and card scan; the approved-tools policy from May 2026 brings it down. */
export const SHADOW = { start: 12_000, growth: 0.07, policy: "2026-05", afterPolicy: 0.35 } as const;

// ---------------------------------------------------------------- commitments
/** Take-or-pay commitment with Model vendor A for the contract year March 2026 to February 2027. */
export const COMMITMENT = { vendor: "V-A", from: "2026-03", to: "2027-02", usd: 3_500_000, recognisedAt: "2026-11" } as const;

// ---------------------------------------------------------------- budget
/** Budget = the plan model (no noise) times a factor per category and year: shows where plans were wrong. */
export const BUDGET_FACTORS: Record<number, Record<CategoryId, number>> = {
  2025: { MODEL_API: 0.8, GPU: 1.05, SEATS: 1.1, PLATFORM: 1.0, PEOPLE: 1.08, SHADOW: 0 },
  2026: { MODEL_API: 0.85, GPU: 1.0, SEATS: 1.12, PLATFORM: 0.95, PEOPLE: 1.04, SHADOW: 0 },
  2027: { MODEL_API: 0.92, GPU: 1.0, SEATS: 1.0, PLATFORM: 1.0, PEOPLE: 1.0, SHADOW: 0 },
};

// ---------------------------------------------------------------- benefits
export const BENEFITS = {
  /** Outsourced contact centre (BPO) bills per contact; contained conversations no longer reach it. */
  bpoCostPerContact: 3.2,
  containmentStart: 0.3,
  containmentEnd: 0.45,
  /** Manual cost per document in Finance Shared Services (temporary staff). */
  manualCostPerDocument: 2.8,
  docAutomation: 0.7,
  /** Knowledge assistant: claimed hours saved per active user; soft, never banked. */
  knowledgeUsers: 6_000,
  knowledgeHoursPerUser: 1.5,
  knowledgeHourlyCost: 55,
} as const;

// ---------------------------------------------------------------- accounting policy
export const ACCOUNTING = {
  /** Share of engineering effort on development-phase projects (from time tracking): capitalised under IAS 38. */
  developmentShare: 0.3,
  waccRate: 0.09,
} as const;
