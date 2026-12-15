/**
 * Builds the model and writes every table to data/ as CSV (money as decimal USD from integer cents).
 * Fails if any control check fails, so a broken number never reaches the CSVs or the web app.
 */
import { writeCsv } from "../src/engine/csv";
import { formatCents, toCents } from "../src/engine/money";
import { MONTHS, isActual, yearOf } from "../src/engine/period";
import { BUSINESS_UNITS, CATEGORIES, TEAMS, USE_CASES, VENDORS } from "../src/engine/masterdata";
import { INITIATIVES } from "../src/engine/benefits";
import { INVESTMENT_CASES, cashFlow, metrics } from "../src/engine/investments";
import { buildModel } from "../src/engine/model";
import { engineeringMonth, netBenefit, unitCosts } from "../src/engine/figures";

const m = buildModel();
const failed = m.controls.filter((c) => !c.passed);
if (failed.length) {
  for (const c of failed) console.error(`Control failed: ${c.id} ${c.description}: expected ${c.expected}, got ${c.actual}`);
  process.exit(1);
}
const d = (name: string) => `data/${name}.csv`;
const usd = formatCents;
const usdN = (x: number) => formatCents(toCents(x));

writeCsv(d("dim_period"), ["month", "year", "quarter", "is_actual"], MONTHS.map((mo) => [mo, yearOf(mo), `Q${Math.ceil(Number(mo.slice(5)) / 3)}`, isActual(mo)]));
writeCsv(d("dim_business_unit"), ["business_unit", "name", "employees"], BUSINESS_UNITS.map((b) => [b.id, b.name, b.employees]));
writeCsv(d("dim_use_case"), ["use_case", "name", "owner", "business_unit", "unit"], [...USE_CASES.map((u) => [u.id, u.name, u.owner, u.businessUnit ?? "split by employees / token share", u.unit]), ["SHADOW", "Shadow AI", "CIO", "claimant's unit", ""]]);
writeCsv(d("dim_category"), ["category", "name", "driver", "source"], CATEGORIES.map((c) => [c.id, c.name, c.driver, c.source]));
writeCsv(d("dim_vendor"), ["vendor", "name", "category", "source"], VENDORS.map((v) => [v.id, v.name, v.category, v.source]));
writeCsv(d("dim_team"), ["team", "name", "internal_fte_jan_2025", "contractor_fte_jan_2025"], TEAMS.map((t) => [t.id, t.name, t.internal, t.contractors]));
writeCsv(d("dim_initiative"), ["initiative", "name", "use_case", "type", "status", "owner", "evidence", "in_ai_spend"], INITIATIVES.map((i) => [i.id, i.name, i.useCase, i.type, i.status, i.owner, i.evidence, i.reducesAiSpend === true]));

writeCsv(d("fact_spend_lines"), ["line_id", "month", "version", "source", "vendor", "category", "use_case", "business_unit", "tagged", "shadow", "amount_usd", "note"],
  m.lines.map((l) => [l.lineId, l.month, isActual(l.month) ? "Actual" : "Forecast", l.source, l.vendor, l.category, l.useCase ?? "", l.businessUnit ?? "", l.tagged, l.shadow, usd(l.amount), l.note]));
writeCsv(d("fact_budget"), ["month", "category", "amount_usd"], m.budget.map((b) => [b.month, b.category, usd(b.amount)]));
writeCsv(d("fact_showback"), ["month", "version", "use_case", "business_unit", "layer", "amount_usd"],
  m.showback.map((r) => [r.month, isActual(r.month) ? "Actual" : "Forecast", r.useCase, r.businessUnit, r.layer, usd(r.amount)]));
writeCsv(d("fact_usage"), ["month", "use_case", "tasks", "tokens_m", "frontier_tokens_m", "small_tokens_m", "cost_usd", "cost_without_routing_usd"],
  m.usage.map((u) => [u.month, u.useCase, u.tasks, u.tokensM.toFixed(3), u.frontierTokensM.toFixed(3), u.smallTokensM.toFixed(3), usd(u.cost), usd(u.costWithoutRouting)]));
writeCsv(d("fact_engineering"), ["month", "team", "internal_fte", "contractor_fte", "attrition_fte", "redundancy_fte", "released_contractor_fte", "agent_share", "agent_prs", "agent_attempts", "acceptance_rate", "human_prs", "review_hours", "rework_hours", "baseline_fte", "labour_cost_usd", "tokens_m", "token_cost_usd", "agent_platform_cost_usd"],
  m.engineering.map((e) => [e.month, e.team, e.internalFte, e.contractorFte, e.attritionFte, e.redundancyFte, e.releasedContractorFte, e.agentShare, e.agentPrs, e.agentAttempts, e.acceptanceRate, e.humanPrs, e.reviewHours, e.reworkHours, e.baselineFte, usd(e.labourCost), e.tokensM, usd(e.tokenCost), usd(e.agentPlatformCost)]));
writeCsv(d("fact_savings"), ["month", "initiative", "amount_usd"], m.savings.map((s) => [s.month, s.initiative, usd(s.amount)]));
writeCsv(d("fact_transition_costs"), ["month", "use_case", "item", "kind", "amount_usd"], m.transition.map((t) => [t.month, t.useCase, t.item, t.kind, usd(t.amount)]));
writeCsv(d("fact_capitalisation"), ["month", "baseline_cost_usd", "labour_cost_usd", "agent_cost_usd", "capitalised_labour_usd", "capitalised_agent_usd", "baseline_capitalised_usd", "cash_saving_usd", "ebitda_saving_usd"],
  m.capitalisation.map((c) => [c.month, usd(c.baselineCost), usd(c.labourCost), usd(c.agentCost), usd(c.capitalisedLabour), usd(c.capitalisedAgent), usd(c.baselineCapitalised), usd(c.cashSaving), usd(c.ebitdaSaving)]));
writeCsv(d("fact_provisions"), ["month", "provision", "opening_usd", "charge_usd", "utilised_usd", "closing_usd"], m.provisions.map((p) => [p.month, p.provision, usd(p.opening), usd(p.charge), usd(p.utilised), usd(p.closing)]));
writeCsv(d("fact_commitment"), ["month", "is_actual", "drawn_usd", "cumulative_usd"], m.commitment.map((c) => [c.month, c.isActual, usd(c.drawn), usd(c.cumulative)]));
writeCsv(d("fact_agent_register"), ["month", "agent", "name", "use_case", "team", "autonomy", "human_in_loop", "tasks", "success_rate", "token_cost_usd"],
  m.agents.map((a) => [a.month, a.id, a.name, a.useCase, a.team, a.autonomy, a.humanInLoop, a.tasks, a.successRate === null ? "" : a.successRate.toFixed(3), usd(a.tokenCost)]));
const caseRows: (string | number)[][] = [];
const metricRows: (string | number)[][] = [];
for (const c of INVESTMENT_CASES) {
  for (const [view, years] of [["Business case", c.plan], ["Current view", m.caseActuals.get(c.id)!]] as const) {
    for (const y of years) caseRows.push([c.id, view, y.year, usdN(y.benefits), usdN(y.tokenCost), usdN(y.otherRunCost), usdN(y.oneOff), usdN(cashFlow(y))]);
    const k = metrics(years);
    metricRows.push([c.id, view, usdN(k.npv), k.irr === null ? "" : k.irr.toFixed(4), k.payback === null ? "" : k.payback.toFixed(2), usdN(k.total)]);
  }
}
writeCsv(d("fact_investment_cases"), ["case", "view", "year", "benefits_usd", "token_cost_usd", "other_run_cost_usd", "one_off_usd", "cash_flow_usd"], caseRows);
writeCsv(d("fact_investment_metrics"), ["case", "view", "npv_usd", "irr", "payback_years", "total_cash_flow_usd"], metricRows);
// Monthly tables for Power BI: the same engine functions one month at a time, so a year in Power BI adds up to
// the figures the web app and the write-ups quote.
writeCsv(d("fact_net_benefit"), ["month", "engineering_cuts_usd", "attribution_adjustment_usd", "other_hard_usd", "avoidance_usd", "ai_spend_usd", "one_off_usd", "net_benefit_usd", "soft_usd", "in_ai_spend_usd"],
  MONTHS.map((mo) => {
    const n = netBenefit(m, (x) => x === mo);
    return [mo, usd(n.engineeringCuts), usd(n.attributionAdjustment), usd(n.otherHard), usd(n.avoidance), usd(n.aiSpend), usd(n.oneOff), usd(n.net), usd(n.soft), usd(n.inAiSpend)];
  }));
writeCsv(d("fact_unit_economics"), ["month", "use_case", "unit", "units", "ai_cost_usd", "token_cost_usd", "platform_cost_usd", "review_rework_cost_usd", "alternative_cost_usd", "alternative"],
  MONTHS.filter(isActual).flatMap((mo) => {
    const e = engineeringMonth(m, mo);
    return unitCosts(m, mo).map((u) => {
      const code = u.useCase === "UC-CODE";
      const n = u.tasks;
      return [mo, u.useCase, u.unit, n, usdN(u.costPerTask * n), code ? usdN(e.agentPrCost.tokens * n) : "", code ? usdN(e.agentPrCost.platform * n) : "",
        code ? usdN((e.agentPrCost.review + e.agentPrCost.rework) * n) : "", u.alternative === null ? "" : usdN(u.alternative * n), u.alternativeLabel];
    });
  }));
writeCsv(d("fact_controls"), ["check", "description", "expected_usd", "actual_usd", "passed"], m.controls.map((c) => [c.id, c.description, usd(c.expected), usd(c.actual), c.passed]));

console.log(`Wrote data/ (${m.lines.length} spend lines, ${m.showback.length} showback rows); ${m.controls.length} control checks passed.`);
