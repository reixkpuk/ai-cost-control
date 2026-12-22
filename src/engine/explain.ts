/**
 * "Explain this result": the facts an explanation may use, a prepared explanation built from them, and the
 * control that checks any explanation (prepared or written by Claude) against them.
 *
 * The engine calculates every figure; an explanation only puts them into words. Each point cites the facts it
 * uses, and every number in its text must be one of those facts, written the same way. An explanation that
 * brings in a number of its own is rejected, so no number on screen comes from the model.
 */
import type { Cents } from "./money";
import { LAST_ACTUAL } from "./period";
import { CATEGORIES } from "./masterdata";
import type { Model } from "./model";
import { agentAttributable, budget, budgetByCategoryYear, commitmentStatus, engineeringMonth, netBenefit, spend, spendByCategoryYear, tagCoverage, tokenEconomics, unitCosts } from "./figures";

export interface Fact {
  id: string;
  label: string;
  /** Exactly as an explanation must write it, e.g. "$16.0M", "+4.9%", "Nov 2026". */
  value: string;
}

export interface ExplainPoint {
  text: string;
  fact_ids: string[];
}

export interface Explanation {
  headline: ExplainPoint;
  points: ExplainPoint[];
  /** A limitation in words; it may not contain numbers. */
  caveat: string | null;
}

const MONTH_NAMES = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const monthText = (mo: string) => `${MONTH_NAMES[Number(mo.slice(5, 7)) - 1]} ${mo.slice(0, 4)}`;
/** $16.0M (no sign). */
export const usdText = (c: Cents, digits = 1) => `$${(Math.abs(c) / 1e8).toFixed(digits)}M`;
/** +$0.7M / -$0.3M; an amount that rounds to zero has no sign. */
export const signedUsdText = (c: Cents) => {
  const s = usdText(c);
  return s === "$0.0M" ? s : `${c > 0 ? "+" : "-"}${s}`;
};
const signedPctText = (x: number) => {
  const s = `${Math.abs(x * 100).toFixed(1)}%`;
  return s === "0.0%" ? s : `${x > 0 ? "+" : "-"}${s}`;
};
const shareText = (x: number) => `${Math.round(x * 100)}%`;
const dollars = (x: number, digits = 0) => `$${x.toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits })}`;

/** The month token prices are compared with: the last one before the first price cut (July 2025). */
const PRICE_BASE_MONTH = "2025-06";

/** The facts behind the Summary: FY2026 spend and net benefit, FY2027 outlook, and the latest month's unit costs. */
export function explainFacts(m: Model): Fact[] {
  const y26 = { year: 2026 };
  const y27 = { year: 2027 };
  const [s26, b26, s27, b27] = [spend(m, y26), budget(m, y26), spend(m, y27), budget(m, y27)];
  const nb26 = netBenefit(m, y26);
  const nb27 = netBenefit(m, y27);
  const credited26 = agentAttributable(m, y26);
  const eng = engineeringMonth(m, LAST_ACTUAL);
  const before = tokenEconomics(m, PRICE_BASE_MONTH);
  const now = tokenEconomics(m, LAST_ACTUAL);
  const csa = unitCosts(m, LAST_ACTUAL).find((u) => u.useCase === "UC-CSA")!;
  const last = monthText(LAST_ACTUAL);

  const facts: Fact[] = [
    { id: "year", label: "Year explained", value: "FY2026" },
    { id: "next_year", label: "Forecast year", value: "FY2027" },
    { id: "cutoff", label: "Actuals closed to", value: last },
    { id: "spend", label: "AI spend FY2026", value: usdText(s26) },
    { id: "budget", label: "AI budget FY2026", value: usdText(b26) },
    { id: "variance", label: "FY2026 spend vs budget (positive = overspend)", value: signedUsdText(s26 - b26) },
    { id: "variance_pct", label: "FY2026 spend vs budget, percent", value: signedPctText((s26 - b26) / b26) },
    { id: "spend_next", label: "AI spend forecast FY2027", value: usdText(s27) },
    { id: "budget_next", label: "AI budget FY2027", value: usdText(b27) },
  ];
  for (const c of CATEGORIES) {
    const v = spendByCategoryYear(m, y26, c.id) - budgetByCategoryYear(m, y26, c.id);
    facts.push({ id: `cat_${c.id}`, label: `${c.name}: FY2026 spend vs budget`, value: signedUsdText(v) });
  }
  facts.push(
    { id: "price_month", label: "Month token prices are compared with", value: monthText(PRICE_BASE_MONTH) },
    { id: "price_before", label: `Price per million tokens, ${monthText(PRICE_BASE_MONTH)}`, value: dollars(before.pricePerM, 2) },
    { id: "price_now", label: `Price per million tokens, ${last}`, value: dollars(now.pricePerM, 2) },
    { id: "token_growth", label: `Token volume, ${last} as a multiple of ${monthText(PRICE_BASE_MONTH)}`, value: `${Math.round(now.tokensB / before.tokensB)}x` },
    { id: "net", label: "Net AI benefit FY2026, cost view", value: signedUsdText(nb26.net) },
    { id: "net_next", label: "Net AI benefit forecast FY2027, cost view", value: signedUsdText(nb27.net) },
    { id: "cuts", label: "Engineering headcount cuts FY2026", value: usdText(nb26.engineeringCuts) },
    { id: "credited", label: "Engineering benefit credited to agents FY2026", value: usdText(credited26) },
    { id: "not_credited", label: "Headcount cuts not credited to AI FY2026 (less work delivered)", value: usdText(nb26.engineeringCuts - credited26) },
    { id: "credited_next", label: "Engineering benefit credited to agents FY2027", value: usdText(agentAttributable(m, y27)) },
    { id: "other_hard", label: "Other hard savings FY2026", value: usdText(nb26.otherHard) },
    { id: "one_off", label: "One-off costs FY2026 (opex and amortisation)", value: usdText(nb26.oneOff) },
    { id: "soft", label: "Soft savings claimed FY2026 (never counted)", value: usdText(nb26.soft) },
    { id: "agent_pr", label: `Agent-written pull request, fully loaded, ${last}`, value: dollars(eng.agentPrCost.total) },
    { id: "dev_pr", label: `Developer-written pull request, ${last}`, value: dollars(eng.humanPrCost) },
    { id: "agent_pr_tokens", label: "Tokens as a share of the agent pull request cost", value: shareText(eng.agentPrCost.tokens / eng.agentPrCost.total) },
    { id: "agent_fte", label: `Coding agents' net output, ${last}`, value: `${Math.round(eng.agentNetFte)} FTE` },
    { id: "agent_share", label: `Share of merged pull requests written by agents, ${last}`, value: shareText(eng.agentShare) },
    { id: "service", label: `Service conversation by the AI agent, ${last}`, value: dollars(csa.costPerTask, 2) },
    { id: "service_alt", label: "Service conversation at the outsourced contact centre", value: dollars(csa.alternative!, 2) },
    { id: "tagged", label: `AI spend tagged to a use case, ${last}`, value: shareText(tagCoverage(m, LAST_ACTUAL)) },
    { id: "shortfall", label: "Model vendor A commitment shortfall (provided for)", value: usdText(commitmentStatus(m).shortfall, 2) },
  );
  return facts;
}

/**
 * Every number in a text, with its unit ("$16.0M", "4.9%", "20x", "FY2026") and any sign written directly
 * before it. References to accounting standards ("IAS 37", "IFRS 16") are names, not figures.
 */
export function numbersIn(text: string): string[] {
  return [...text.replace(/−/g, "-").replace(/\b(?:IAS|IFRS|IFRIC) \d+(?:\.\d+)*/g, "").matchAll(/(?:(?<![\w)])[+-])?(?:FY|\$)?\d+(?:,\d{3})*(?:\.\d+)?(?:[MBKkx]\b|%)?/g)].map((x) => x[0]);
}

const unsigned = (v: string) => v.replace(/^[+-]/, "");

/**
 * Checks an explanation against the facts: every cited id exists, every point cites at least one fact, and every
 * number in the text is a number of one of the cited facts. The sign may be left out (words such as "over" carry
 * it), but a sign that is written must be the fact's. Returns the problems, empty when it passes.
 */
export function checkExplanation(e: Explanation, facts: readonly Fact[]): string[] {
  const byId = new Map(facts.map((f) => [f.id, f]));
  const problems: string[] = [];
  const check = (p: ExplainPoint, where: string) => {
    if (p.fact_ids.length === 0) problems.push(`${where} cites no fact.`);
    const allowed = new Set<string>();
    for (const id of p.fact_ids) {
      const f = byId.get(id);
      if (!f) problems.push(`${where} cites an unknown fact "${id}".`);
      else for (const v of numbersIn(f.value)) allowed.add(v).add(unsigned(v));
    }
    for (const v of numbersIn(p.text)) if (!allowed.has(v)) problems.push(`${where} uses ${v}, which is not one of its cited facts.`);
  };
  check(e.headline, "The headline");
  e.points.forEach((p, i) => check(p, `Point ${i + 1}`));
  if (e.caveat && numbersIn(e.caveat).length) problems.push("The caveat may not contain numbers.");
  if (e.points.length === 0) problems.push("The explanation has no points.");
  return problems;
}

/** A prepared explanation from the facts alone, for demo mode (no API key). It passes checkExplanation. */
export function preparedExplanation(facts: readonly Fact[]): Explanation {
  const byId = new Map(facts.map((f) => [f.id, f.value]));
  const v = (id: string) => {
    const x = byId.get(id);
    if (x === undefined) throw new Error(`Unknown fact ${id}`);
    return x;
  };
  const u = (id: string) => unsigned(v(id));
  const side = (id: string) => (v(id).startsWith("-") ? "under" : "over");
  const benefit = (id: string) => (v(id).startsWith("-") ? "a net cost" : "a net benefit");

  // Largest overspend and largest underspend by category, read from the facts themselves.
  const cats = facts.filter((f) => f.id.startsWith("cat_")).map((f) => ({ id: f.id, name: f.label.split(":")[0]!, amount: Number(f.value.replace(/[$M]/g, "")) }));
  const top = cats.reduce((a, b) => (b.amount > a.amount ? b : a));
  const low = cats.reduce((a, b) => (b.amount < a.amount ? b : a));

  const points: ExplainPoint[] = [
    {
      text: `${top.name} is the largest variance, ${u(top.id)} ${side(top.id)} budget` + (low.amount < 0 ? `, partly offset by ${low.name}, ${u(low.id)} under.` : "."),
      fact_ids: low.amount < 0 ? [top.id, low.id] : [top.id],
    },
    {
      text: `The price per million tokens moved from ${v("price_before")} in ${v("price_month")} to ${v("price_now")} in ${v("cutoff")}, but token volume is ${v("token_growth")} what it was. Volume, not price, drives the bill.`,
      fact_ids: ["price_before", "price_month", "price_now", "cutoff", "token_growth"],
    },
    {
      text: `The ${v("year")} net is ${v("credited")} of engineering benefit credited to agents plus ${v("other_hard")} of other hard savings, less ${v("spend")} of AI spend and ${v("one_off")} of one-off costs. `
        + `Headcount cuts were ${v("cuts")}; the ${v("not_credited")} that came from delivering less work is not credited to AI.`,
      fact_ids: ["year", "credited", "other_hard", "spend", "one_off", "cuts", "not_credited"],
    },
    {
      text: `An agent-written pull request costs ${v("agent_pr")} fully loaded, against ${v("dev_pr")} for a developer. Tokens are ${v("agent_pr_tokens")} of the agent's cost; most of the rest is developer time spent on review and rework.`,
      fact_ids: ["agent_pr", "dev_pr", "agent_pr_tokens"],
    },
    {
      text: `The ${v("next_year")} forecast is ${benefit("net_next")} of ${u("net_next")}. It rests on the benefit credited to agents moving from ${v("credited")} to ${v("credited_next")}, while AI spend goes to ${v("spend_next")}.`,
      fact_ids: ["next_year", "net_next", "credited", "credited_next", "spend_next"],
    },
  ];
  return {
    headline: {
      text: `AI spend ends ${v("year")} at ${v("spend")}, ${u("variance")} (${u("variance_pct")}) ${side("variance")} budget, with ${benefit("net")} of ${u("net")} after all AI spend and one-off costs.`,
      fact_ids: ["year", "spend", "variance", "variance_pct", "net"],
    },
    points,
    caveat: "Net benefit is a cost view before IAS 38 capitalisation, and the last month of the year is still a forecast. Soft savings are left out.",
  };
}
