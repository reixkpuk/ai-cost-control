import { describe, expect, it } from "vitest";
import { buildModel } from "../src/engine/model";
import { agentAttributable, budget, commitmentStatus, engineeringMonth, netBenefit, spend, tagCoverage, tokenEconomics, unitCosts } from "../src/engine/figures";
import { INVESTMENT_CASES, metrics } from "../src/engine/investments";

// The README and docs/case-study.md quote these figures. If the model changes, this test fails
// until the write-ups are updated with the new numbers.
const m = buildModel();
const M = (c: number) => Math.round(c / 1e7) / 10; // cents -> USD millions, 1 decimal

describe("headline figures quoted in the write-ups", () => {
  it("spend and budget", () => {
    expect(M(spend(m, { year: 2026 }))).toBe(16.0);
    expect(M(spend(m, { year: 2026 }) - budget(m, { year: 2026 }))).toBe(0.7);
    expect(M(spend(m, { year: 2027 }))).toBe(19.1);
  });
  it("tagging, tokens and unit costs", () => {
    expect(Math.round(tagCoverage(m, "2026-11") * 100)).toBe(96);
    expect(Math.round(tagCoverage(m, "2025-01") * 100)).toBe(74);
    expect(tokenEconomics(m, "2026-11").pricePerM.toFixed(2)).toBe("3.62");
    expect(tokenEconomics(m, "2025-06").pricePerM.toFixed(2)).toBe("7.61");
    const u = unitCosts(m, "2026-11");
    expect(u.find((x) => x.useCase === "UC-CSA")!.costPerTask.toFixed(2)).toBe("1.38");
    expect(u.find((x) => x.useCase === "UC-DOC")!.costPerTask.toFixed(2)).toBe("0.41");
  });
  it("agents vs developers", () => {
    const e = engineeringMonth(m, "2026-11");
    expect(Math.round(e.agentPrCost.total)).toBe(336);
    expect(Math.round(e.humanPrCost)).toBe(1372);
    expect(Math.round(e.fte)).toBe(633);
    expect(Math.round(e.agentShare * 100)).toBe(20);
  });
  it("savings and net benefit", () => {
    const nb = netBenefit(m, { year: 2026 });
    expect(M(nb.engineeringCuts)).toBe(22.3);
    expect(M(agentAttributable(m, { year: 2026 }))).toBe(13.7);
    expect(M(nb.net)).toBe(1.2);
    expect(M(netBenefit(m, { year: 2027 }).net)).toBe(28.0);
    expect(M(nb.soft)).toBe(5.3);
  });
  it("commitment and investment cases", () => {
    expect(Math.round(commitmentStatus(m).shortfall / 1e6) / 100).toBe(0.45);
    const code = INVESTMENT_CASES.find((c) => c.id === "INV-CODE")!;
    expect(Math.round(metrics(m.caseActuals.get(code.id)!).npv / 1e5) / 10).toBe(66.3);
    expect(Math.round(metrics(code.plan).npv / 1e5) / 10).toBe(69.6);
  });
});
