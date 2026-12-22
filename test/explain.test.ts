/**
 * "Explain this result": the facts tie to the figures, the prepared explanation passes the control, and the control
 * rejects any number that is not one of the cited facts (so Claude cannot put a number of its own on screen).
 */
import { describe, expect, it } from "vitest";
import { ExplainError, ExplanationSchema, MODEL, explainWithClaude } from "../src/ai/explain";
import { checkExplanation, explainFacts, numbersIn, preparedExplanation, type Explanation } from "../src/engine/explain";
import { budget, netBenefit, spend } from "../src/engine/figures";
import { buildModel } from "../src/engine/model";

const m = buildModel();
const facts = explainFacts(m);
const value = (id: string) => facts.find((f) => f.id === id)?.value;

const reply = (answer: unknown, stop_reason = "end_turn") => (async () => new Response(JSON.stringify({
  id: "msg_test", type: "message", role: "assistant", model: MODEL, stop_reason, stop_sequence: null,
  content: [{ type: "text", text: typeof answer === "string" ? answer : JSON.stringify(answer) }], usage: { input_tokens: 10, output_tokens: 10 },
}), { status: 200, headers: { "content-type": "application/json" } })) as typeof fetch;

describe("explain this result", () => {
  it("builds its facts from the engine's figures", () => {
    expect(new Set(facts.map((f) => f.id)).size).toBe(facts.length);
    expect(value("spend")).toBe("$16.0M");
    expect(value("variance")).toBe("+$0.7M");
    expect(value("variance_pct")).toBe("+4.9%");
    expect(value("cat_MODEL_API")).toBe("+$0.9M");
    expect(value("net")).toBe("+$0.3M");
    expect(value("net_next")).toBe("+$26.5M");
    expect(value("credited")).toBe("$13.7M");
    expect(value("agent_pr")).toBe("$336");
    expect(value("dev_pr")).toBe("$1,372");
    expect(value("shortfall")).toBe("$0.45M");
    expect(value("token_growth")).toBe("20x");
  });

  it("the net benefit sentence adds up, exactly and as rounded on screen", () => {
    const nb = netBenefit(m, { year: 2026 });
    // The sentence leaves cost avoidance out, so it holds only while avoidance is zero.
    expect(nb.avoidance).toBe(0);
    expect(nb.engineeringCuts + nb.attributionAdjustment + nb.otherHard - nb.aiSpend - nb.oneOff).toBe(nb.net);
    const n = (id: string) => Math.round(Number(value(id)!.replace(/[$M+]/g, "")) * 10);
    expect(n("credited") + n("other_hard") - n("spend") - n("one_off")).toBe(n("net"));
    expect(n("cuts") - n("credited")).toBe(n("not_credited"));
    expect(spend(m, { year: 2026 })).toBeGreaterThan(budget(m, { year: 2026 }));
  });

  it("prepares an explanation that passes the control and has the live format", () => {
    const e = preparedExplanation(facts);
    expect(ExplanationSchema.parse(e)).toEqual(e);
    expect(checkExplanation(e, facts)).toEqual([]);
    expect(e.headline.text).toBe("AI spend ends FY2026 at $16.0M, $0.7M (4.9%) over budget, with a net benefit of $0.3M after all AI spend and one-off costs.");
    expect(e.points[0]!.text).toBe("Model API usage is the largest variance, $0.9M over budget, partly offset by AI seat licences, $0.3M under.");
  });

  it("finds every number with its unit and sign, but not accounting standards", () => {
    expect(numbersIn("+$1,234.5M, −4.8% and $336 in FY2027, 20x, 122 FTE under IAS 37.66")).toEqual(["+$1,234.5M", "-4.8%", "$336", "FY2027", "20x", "122"]);
  });

  it("rejects numbers that are not cited facts, wrong signs, unknown facts and numbers in the caveat", () => {
    const ok = preparedExplanation(facts);
    const head = (text: string, fact_ids: string[]): Explanation => ({ ...ok, headline: { text, fact_ids } });
    const bad = (e: Explanation) => checkExplanation(e, facts).join(" ");
    expect(bad(head("Spend is $16.1M.", ["spend"]))).toMatch(/\$16\.1M/);
    expect(bad(head("Spend is $16.0M.", ["budget"]))).toMatch(/not one of its cited facts/);
    expect(bad(head("Agents replace 150 FTE.", ["agent_fte"]))).toMatch(/uses 150/);
    expect(bad(head("Spend is $16.0 million.", ["spend"]))).toMatch(/uses \$16\.0,/);
    expect(bad(head("The variance is -$0.7M.", ["variance"]))).toMatch(/uses -\$0\.7M/);
    expect(bad(head("Spend is $16.0M.", ["spend", "nope"]))).toMatch(/unknown fact "nope"/);
    expect(bad(head("Spend is high.", []))).toMatch(/cites no fact/);
    expect(bad({ ...ok, caveat: "Could be 2% higher." })).toMatch(/caveat may not contain numbers/);
    expect(bad({ ...ok, points: [] })).toMatch(/no points/);
  });

  it("live mode returns Claude's explanation when it ties, and rejects one that does not", async () => {
    const good = preparedExplanation(facts);
    const a = await explainWithClaude(facts, { apiKey: "test", fetch: reply(good) });
    expect(a).toEqual({ explanation: good, source: MODEL });
    const wrong = { ...good, points: [{ text: "Model usage is $1.1M over.", fact_ids: ["cat_MODEL_API"] }] };
    await expect(explainWithClaude(facts, { apiKey: "test", fetch: reply(wrong) })).rejects.toThrow(/did not tie/);
    await expect(explainWithClaude(facts, { apiKey: "test", fetch: reply('{"headline":', "schema_enforcement_failed") })).rejects.toBeInstanceOf(ExplainError);
    await expect(explainWithClaude(facts, { apiKey: "test", fetch: reply(good, "refusal") })).rejects.toThrow(/declined/);
  });
});
