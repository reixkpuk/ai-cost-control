import { describe, expect, it } from "vitest";
import { allocateCents } from "../src/engine/money";
import { MONTHS, isActual } from "../src/engine/period";
import { COMMITMENT, ENGINEERING, USE_CASES } from "../src/engine/masterdata";
import { INITIATIVES, START_FTE } from "../src/engine/benefits";
import { INVESTMENT_CASES, applyScenario, irr, metrics, npv, payback } from "../src/engine/investments";
import { buildModel, sumC } from "../src/engine/model";
import { taggingCoverage } from "../src/engine/spend";

const m = buildModel();

describe("money", () => {
  it("allocates cents exactly, whatever the weights", () => {
    for (const [total, w] of [[100, [1, 1, 1]], [-101, [3, 2, 0]], [7, [0, 0]], [1_000_003, [0.1, 0.7, 0.2]]] as const) {
      const parts = allocateCents(total, w);
      expect(parts.reduce((a, b) => a + b, 0)).toBe(total);
      parts.forEach((p) => expect(Number.isInteger(p)).toBe(true));
    }
  });
});

describe("model", () => {
  it("is deterministic", () => {
    const again = buildModel();
    expect(sumC(again.lines, (l) => l.amount)).toBe(sumC(m.lines, (l) => l.amount));
    expect(again.savings).toEqual(m.savings);
  });
  it("passes every control check", () => {
    expect(m.controls.filter((c) => !c.passed)).toEqual([]);
  });
  it("keeps all money in integer cents", () => {
    for (const l of m.lines) expect(Number.isInteger(l.amount)).toBe(true);
    for (const r of m.showback) expect(Number.isInteger(r.amount)).toBe(true);
  });
  it("ties showback to spend in every month, and nothing stays on the shared platform", () => {
    for (const month of MONTHS) {
      expect(sumC(m.showback.filter((r) => r.month === month), (r) => r.amount)).toBe(sumC(m.lines.filter((l) => l.month === month), (l) => l.amount));
    }
    expect(m.showback.some((r) => r.useCase === "UC-PLAT")).toBe(false);
  });
  it("only actual months have untagged lines; forecast is made by use case", () => {
    for (const l of m.lines.filter((x) => !x.tagged && !x.shadow)) expect(isActual(l.month)).toBe(true);
    for (const l of m.lines.filter((x) => !isActual(x.month) && !x.shadow)) expect(l.useCase).not.toBeNull();
  });
  it("raises tagging coverage over time", () => {
    expect(taggingCoverage("VENDOR_INVOICE", "2026-11")).toBeGreaterThan(taggingCoverage("VENDOR_INVOICE", "2025-01"));
  });
  it("books the commitment shortfall once, and drawdown plus shortfall equals the commitment", () => {
    expect(m.lines.filter((l) => l.lineId === "L-PROV-01")).toHaveLength(1);
    expect(m.commitment.at(-1)!.cumulative + m.shortfall).toBe(Math.round(COMMITMENT.usd * 100));
  });
  it("engineering headcount moves only by attrition, redundancy and contractor releases", () => {
    const last = m.engineering.filter((e) => e.month === "2027-12");
    const fte = sumC(last, (e) => e.internalFte + e.contractorFte);
    const out = sumC(last, (e) => e.attritionFte + e.redundancyFte + e.releasedContractorFte);
    expect(Math.abs(fte + out - START_FTE)).toBeLessThan(1);
    expect(sumC(last, (e) => e.redundancyFte)).toBeCloseTo(ENGINEERING.redundancy.fte, 0);
  });
  it("never counts soft savings in an investment case", () => {
    const soft = INITIATIVES.filter((i) => i.type === "Soft").map((i) => i.useCase);
    for (const c of INVESTMENT_CASES) expect(soft.includes(c.useCase)).toBe(false);
  });
  it("counts only agent-attributable engineering benefit in the coding case", () => {
    const y2026 = m.caseActuals.get("INV-CODE")!.find((y) => y.year === 2026)!;
    const attributable = sumC(m.capitalisation.filter((c) => c.month.startsWith("2026")), (c) => c.baselineCost - c.labourCost) / 100;
    expect(y2026.benefits).toBeCloseTo(attributable, 2);
  });
  it("gives every agent an owner use case and autonomy level", () => {
    const ids = new Set(USE_CASES.map((u) => u.id));
    for (const a of m.agents) {
      expect(ids.has(a.useCase)).toBe(true);
      expect(a.autonomy).toBeTruthy();
    }
  });
});

describe("investment maths", () => {
  it("NPV discounts at year end", () => {
    expect(npv([109], 0.09)).toBeCloseTo(100, 6);
  });
  it("IRR solves NPV = 0", () => {
    const r = irr([-100, 60, 60])!;
    expect(npv([-100, 60, 60], r)).toBeCloseTo(0, 6);
    expect(irr([10, 10])).toBeNull();
  });
  it("payback interpolates within the year", () => {
    expect(payback([-100, 50, 100])).toBeCloseTo(2.5, 6);
    expect(payback([-100, 10])).toBeNull();
  });
  it("scenarios touch only years not yet closed", () => {
    const base = m.caseActuals.get("INV-CSA")!;
    const s = applyScenario(base, { tokenPrice: 2, adoption: 0.5 });
    expect(s[0]).toEqual(base[0]);
    expect(s[1]).toEqual(base[1]);
    expect(s[2]!.benefits).toBeCloseTo(base[2]!.benefits * 0.5, 6);
    expect(metrics(s).npv).toBeLessThan(metrics(base).npv);
  });
});

describe("monthly tables for Power BI", () => {
  it("net benefit by month adds up to the year figures", async () => {
    const { buildModel } = await import("../src/engine/model");
    const { netBenefit } = await import("../src/engine/figures");
    const { MONTHS, yearOf } = await import("../src/engine/period");
    const m = buildModel();
    for (const year of [2025, 2026, 2027]) {
      const y = netBenefit(m, { year });
      const months = MONTHS.filter((mo) => yearOf(mo) === year).map((mo) => netBenefit(m, (x) => x === mo));
      for (const k of Object.keys(y) as (keyof typeof y)[]) expect(months.reduce((a, n) => a + n[k], 0), `${year} ${k}`).toBe(y[k]);
    }
  });
});
