import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseCsv } from "../src/engine/csvparse";
import { buildModel } from "../src/engine/model";
import { agentAttributable, budget, commitmentStatus, engineeringMonth, netBenefit, spend, tagCoverage, unitCosts } from "../src/engine/figures";

// Controls check for the Power BI report: recompute its check figures from the committed data/ CSVs (the files
// Power BI loads from GitHub) the way powerbi/measures.dax computes them, and tie each one to the engine.
// If a measure's logic or a CSV changes, update both sides together.
const csv = (name: string) => parseCsv(readFileSync(`data/${name}.csv`, "utf8"));
const n = (s: string | undefined) => Number(s ?? 0);
const sum = (rows: Record<string, string>[], col: string) => rows.reduce((a, r) => a + n(r[col]), 0);
const inYear = (y: number) => (r: Record<string, string>) => r.month!.startsWith(`${y}-`);
const usd = (cents: number) => cents / 100;

const m = buildModel();
const lines = csv("fact_spend_lines");
const bud = csv("fact_budget");
const nb = csv("fact_net_benefit");
const units = csv("fact_unit_economics");
const sav = csv("fact_savings");
const ini = new Map(csv("dim_initiative").map((r) => [r.initiative!, r]));
const prov = csv("fact_provisions");

describe("Power BI measures tie to the engine (from the CSVs Power BI loads)", () => {
  for (const y of [2025, 2026, 2027]) {
    it(`AI Spend USD and Budget USD, FY${y}`, () => {
      expect(sum(lines.filter(inYear(y)), "amount_usd")).toBeCloseTo(usd(spend(m, { year: y })), 2);
      expect(sum(bud.filter(inYear(y)), "amount_usd")).toBeCloseTo(usd(budget(m, { year: y })), 2);
    });

    it(`net benefit measures, FY${y}`, () => {
      const rows = nb.filter(inYear(y));
      const e = netBenefit(m, { year: y });
      expect(sum(rows, "engineering_cuts_usd")).toBeCloseTo(usd(e.engineeringCuts), 2);
      expect(sum(rows, "net_benefit_usd")).toBeCloseTo(usd(e.net), 2);
      expect(sum(rows, "soft_usd")).toBeCloseTo(usd(e.soft), 2);
      // Agent Attributable USD = cuts + attribution adjustment + cost avoidance in the benefit.
      const attr = sum(rows, "engineering_cuts_usd") + sum(rows, "attribution_adjustment_usd") + sum(rows, "avoidance_usd");
      expect(attr).toBeCloseTo(usd(agentAttributable(m, { year: y })), 2);
      // The bridge (Benefit Step USD, steps 1-6) ends on the net benefit.
      const bridge = sum(rows, "engineering_cuts_usd") + sum(rows, "attribution_adjustment_usd") + sum(rows, "other_hard_usd")
        + sum(rows, "avoidance_usd") - sum(rows, "ai_spend_usd") - sum(rows, "one_off_usd");
      expect(bridge).toBeCloseTo(sum(rows, "net_benefit_usd"), 2);
      // Benefit AI Spend USD is the same spend as AI Spend USD.
      expect(sum(rows, "ai_spend_usd")).toBeCloseTo(sum(lines.filter(inYear(y)), "amount_usd"), 2);
      // Soft Savings USD (from the savings register) equals the soft line of the net benefit table and stays out of it.
      const soft = sum(sav.filter((r) => inYear(y)(r) && ini.get(r.initiative!)?.type === "Soft"), "amount_usd");
      expect(soft).toBeCloseTo(sum(rows, "soft_usd"), 2);
    });
  }

  it("Tagged Share Latest % (Nov 2026): shadow AI and the shortfall provision left out", () => {
    const base = lines.filter((r) => r.month === "2026-11" && r.shadow === "false" && r.line_id !== "L-PROV-01");
    const share = sum(base.filter((r) => r.tagged === "true"), "amount_usd") / sum(base, "amount_usd");
    expect(share).toBeCloseTo(tagCoverage(m, "2026-11"), 6);
  });

  it("Agent and Developer PR Cost Latest USD, and unit costs (Nov 2026)", () => {
    const nov = units.filter((r) => r.month === "2026-11");
    const per = (uc: string, col: string) => { const r = nov.find((x) => x.use_case === uc)!; return n(r[col]) / n(r.units); };
    const e = engineeringMonth(m, "2026-11");
    expect(per("UC-CODE", "ai_cost_usd")).toBeCloseTo(e.agentPrCost.total, 2);
    expect(per("UC-CODE", "alternative_cost_usd")).toBeCloseTo(e.humanPrCost, 2);
    for (const u of unitCosts(m, "2026-11")) expect(per(u.useCase, "ai_cost_usd")).toBeCloseTo(u.costPerTask, 2);
  });

  it("Commitment USD and Commitment Shortfall USD", () => {
    const c = commitmentStatus(m);
    expect(sum(prov.filter((r) => r.provision === "Commitment shortfall (IAS 37)"), "charge_usd")).toBeCloseTo(usd(c.shortfall), 2);
    // measures.dax types the commitment as 3,500,000 (masterdata COMMITMENT.usd).
    expect(readFileSync("powerbi/measures.dax", "utf8")).toContain("3500000");
    expect(usd(c.commit)).toBe(3_500_000);
  });
});
