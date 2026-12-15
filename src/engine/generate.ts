/**
 * The generator: monthly AI cost items, usage and engineering throughput for Example Inc.
 * Actual months carry seeded noise; forecast months and the plan (budget basis) do not.
 */
import { Rng } from "./rng";
import { toCents, type Cents } from "./money";
import { MONTHS, monthIndex, isActual, yearOf } from "./period";
import {
  BENEFITS, COPILOT_PRICE, COPILOT_SEATS, ENGINEERING, GPU, PLATFORM_FIXED, PLATFORM_RATE, PLATFORM_TEAM,
  ROUTING_MONTHS, ROUTING_START, SEED, TEAMS, TOKEN_PRICES, USAGE_PROFILES,
  type CategoryId, type Tier, type UseCaseId,
} from "./masterdata";

export interface CostItem {
  month: string;
  useCase: UseCaseId;
  category: CategoryId;
  vendor: string;
  amount: Cents;
  note: string;
}

export interface UsageRow {
  month: string;
  useCase: UseCaseId;
  tasks: number;
  tokensM: number;
  frontierTokensM: number;
  smallTokensM: number;
  cost: Cents;
  /** What the same tokens would have cost without model routing. */
  costWithoutRouting: Cents;
}

export interface EngineeringRow {
  month: string;
  team: string;
  internalFte: number;
  contractorFte: number;
  /** Internal FTE lost to attrition that was not backfilled (excludes the voluntary redundancy). */
  attritionFte: number;
  redundancyFte: number;
  releasedContractorFte: number;
  agentShare: number;
  agentPrs: number;
  agentAttempts: number;
  acceptanceRate: number;
  humanPrs: number;
  reviewHours: number;
  reworkHours: number;
  /** FTE that would deliver the same merged PRs without agents. */
  baselineFte: number;
  labourCost: Cents;
  tokensM: number;
  tokenCost: Cents;
  tokenCostFrontier: Cents;
  agentPlatformCost: Cents;
}

export const priceAt = (tier: Tier, month: string): number => {
  let p = 0;
  for (const s of TOKEN_PRICES[tier]) if (s.from <= month) p = s.usd;
  return p;
};
const stepValue = <T extends { from: string }>(steps: readonly T[], month: string, pick: (s: T) => number): number => {
  let v = 0;
  for (const s of steps) if (s.from <= month) v = pick(s);
  return v;
};
const logistic = (cap: number, k: number, mid: number, t: number) => cap / (1 + Math.exp(-k * (t - mid)));
const ramp = (month: string, start: string, months: number): number => {
  if (month < start) return 0;
  return Math.min(1, (monthIndex(month) - monthIndex(start) + 1) / months);
};
const round1 = (x: number) => Math.round(x * 10) / 10;

export interface GeneratorOutput {
  items: CostItem[];
  usage: UsageRow[];
  engineering: EngineeringRow[];
}

/**
 * Generate every month. `noise` false gives the plan model: the same drivers without random variation,
 * used as the budget basis and for forecast months.
 */
export function generate(opts: { noise: boolean } = { noise: true }): GeneratorOutput {
  const rng = new Rng(SEED);
  const n = (sd: number, month: string) => (opts.noise && isActual(month) ? Math.max(0.5, 1 + rng.normal(0, sd)) : 1);
  const items: CostItem[] = [];
  const usage: UsageRow[] = [];
  const engineering: EngineeringRow[] = [];
  const add = (month: string, useCase: UseCaseId, category: CategoryId, vendor: string, usd: number, note: string) => {
    const amount = toCents(usd);
    if (amount !== 0) items.push({ month, useCase, category, vendor, amount, note });
  };

  for (const month of MONTHS) {
    const t = monthIndex(month);
    const fPrice = priceAt("FRONTIER", month);
    const sPrice = priceAt("SMALL", month);

    // ---------------- usage-driven use cases
    for (const p of USAGE_PROFILES) {
      const tasks = month < p.launch ? 0 : Math.round(logistic(p.cap, p.k, p.mid, t) * n(0.04, month));
      const tokensM = tasks * p.tokensPerTaskM;
      const frontierShare = p.frontierBefore - (p.frontierBefore - p.frontierAfter) * ramp(month, ROUTING_START, ROUTING_MONTHS);
      const frontierTokensM = tokensM * frontierShare;
      const smallTokensM = tokensM - frontierTokensM;
      const fCost = frontierTokensM * fPrice;
      const sCost = smallTokensM * sPrice;
      const noRouting = tokensM * (p.frontierBefore * fPrice + (1 - p.frontierBefore) * sPrice);
      add(month, p.useCase, "MODEL_API", "V-A", fCost, "Frontier model tokens");
      add(month, p.useCase, "MODEL_API", "V-B", sCost, "Small model tokens");
      usage.push({ month, useCase: p.useCase, tasks, tokensM, frontierTokensM, smallTokensM, cost: toCents(fCost) + toCents(sCost), costWithoutRouting: toCents(noRouting) });
    }

    // ---------------- engineering and coding agents
    const launchIdx = monthIndex(ENGINEERING.agentLaunch);
    const maturity = Math.min(1, Math.max(0, (t - launchIdx) / 24));
    const acceptanceRate = 0.55 + 0.25 * maturity;
    const reviewPerPr = 2.5 - 1.0 * maturity;
    const reworkRate = 0.14 - 0.08 * maturity;
    const attritionMonths = month < ENGINEERING.attritionFrom ? 0 : t - monthIndex(ENGINEERING.attritionFrom) + 1;
    const totalInternal0 = TEAMS.reduce((a, x) => a + x.internal, 0);
    const totalContractors0 = TEAMS.reduce((a, x) => a + x.contractors, 0);
    const year = yearOf(month);
    let codeAttempts = 0;
    let codeTokensFrontier = 0;
    let codeTokensSmall = 0;
    let codeCostFrontier = 0;
    let codeCostSmall = 0;
    let devs = 0;
    for (const team of TEAMS) {
      const afterAttrition = team.internal * Math.pow(1 - ENGINEERING.attritionMonthly, attritionMonths);
      const attritionFte = team.internal - afterAttrition;
      const red = ENGINEERING.redundancy;
      const redundancyFte = month >= red.leaveMonth ? (red.fte * team.internal) / totalInternal0 : 0;
      const internalFte = afterAttrition - redundancyFte;
      const releasedContractorFte = ENGINEERING.contractorReleases
        .filter((r) => r.month <= month)
        .reduce((a, r) => a + (r.fte * team.contractors) / totalContractors0, 0);
      const contractorFte = team.contractors - releasedContractorFte;
      const demand = (team.internal + team.contractors) * ENGINEERING.humanPrsPerFte * Math.pow(1 + ENGINEERING.demandGrowth, t / 12);
      const agentShare = t < launchIdx ? 0 : logistic(ENGINEERING.agentShareCap, ENGINEERING.agentShareK, team.adoptionMid, t);
      const agentPrs = Math.round(demand * agentShare * n(0.03, month));
      const agentAttempts = Math.round(agentPrs / acceptanceRate);
      const reviewHours = Math.round(agentPrs * reviewPerPr);
      const reworkHours = Math.round(agentPrs * reworkRate * 6);
      const humanHours = (internalFte + contractorFte) * ENGINEERING.hoursPerFteMonth - reviewHours - reworkHours;
      const humanPrs = Math.round((humanHours / ENGINEERING.hoursPerFteMonth) * ENGINEERING.humanPrsPerFte * n(0.02, month));
      const baselineFte = (humanPrs + agentPrs) / ENGINEERING.humanPrsPerFte;
      const labourUsd = internalFte * ENGINEERING.internalRate[year]! + contractorFte * ENGINEERING.contractorRate[year]!;
      const tokensM = agentAttempts * ENGINEERING.tokensPerAttemptM;
      const tf = tokensM * ENGINEERING.frontierShare;
      const ts = tokensM - tf;
      codeAttempts += agentAttempts;
      codeTokensFrontier += tf;
      codeTokensSmall += ts;
      codeCostFrontier += toCents(tf * fPrice);
      codeCostSmall += toCents(ts * sPrice);
      devs += internalFte + contractorFte;
      engineering.push({
        month, team: team.id,
        internalFte: round1(internalFte), contractorFte: round1(contractorFte),
        attritionFte: round1(attritionFte), redundancyFte: round1(redundancyFte), releasedContractorFte: round1(releasedContractorFte),
        agentShare: Math.round(agentShare * 1000) / 1000, agentPrs, agentAttempts,
        acceptanceRate: Math.round(acceptanceRate * 1000) / 1000, humanPrs, reviewHours, reworkHours,
        baselineFte: round1(baselineFte), labourCost: toCents(labourUsd),
        tokensM, tokenCost: toCents(tf * fPrice) + toCents(ts * sPrice), tokenCostFrontier: toCents(tf * fPrice),
        agentPlatformCost: toCents(agentAttempts * ENGINEERING.agentPlatformPerAttempt),
      });
    }
    add(month, "UC-CODE", "MODEL_API", "V-A", codeCostFrontier / 100, "Coding agent tokens (frontier)");
    add(month, "UC-CODE", "MODEL_API", "V-B", codeCostSmall / 100, "Coding agent tokens (small)");
    if (month >= ENGINEERING.agentLaunch)
      add(month, "UC-CODE", "PLATFORM", "V-P", ENGINEERING.agentPlatformFixed + codeAttempts * ENGINEERING.agentPlatformPerAttempt, "Agent sandboxes and orchestration");
    const unused = month < ENGINEERING.seatRightsizing ? ENGINEERING.unusedSeatShare : 0.02;
    const codeSeats = Math.round(devs * (1 + unused));
    add(month, "UC-CODE", "SEATS", "V-C", codeSeats * ENGINEERING.seatPrice, `${codeSeats} coding assistant seats`);
    usage.push({
      month, useCase: "UC-CODE", tasks: codeAttempts, tokensM: codeTokensFrontier + codeTokensSmall,
      frontierTokensM: codeTokensFrontier, smallTokensM: codeTokensSmall,
      cost: codeCostFrontier + codeCostSmall,
      costWithoutRouting: codeCostFrontier + codeCostSmall,
    });

    // ---------------- seats, GPU, platform, people
    const copilotSeats = stepValue(COPILOT_SEATS, month, (s) => s.seats);
    add(month, "UC-KNOW", "SEATS", "V-D", copilotSeats * COPILOT_PRICE, `${copilotSeats} office copilot seats`);
    const gpuHours = GPU.hoursFrom * Math.pow(1 + GPU.hoursGrowthMonthly, t) * n(0.05, month);
    const gpuRate = year >= 2026 ? GPU.rateFrom2026 : GPU.rate;
    add(month, "UC-FRAUD", "GPU", "V-GPU", gpuHours * gpuRate, "Fraud model training and inference");
    usage.push({ month, useCase: "UC-FRAUD", tasks: Math.round(gpuHours), tokensM: 0, frontierTokensM: 0, smallTokensM: 0, cost: toCents(gpuHours * gpuRate), costWithoutRouting: toCents(gpuHours * gpuRate) });
    add(month, "UC-PLAT", "PLATFORM", "V-P", stepValue(PLATFORM_FIXED, month, (s) => s.usd) * n(0.02, month), "Gateway, vector store, evaluation and observability");
    const fte = stepValue(PLATFORM_TEAM, month, (s) => s.fte);
    add(month, "UC-PLAT", "PEOPLE", "V-PAY", fte * PLATFORM_RATE[year]! * n(0.01, month), `${fte} FTE AI platform team`);
  }
  return { items, usage, engineering };
}

/** Containment rate of the customer service agent: share of conversations that never reach a human. */
export const containmentAt = (month: string): number =>
  BENEFITS.containmentStart + (BENEFITS.containmentEnd - BENEFITS.containmentStart) * ramp(month, "2025-09", 24);
