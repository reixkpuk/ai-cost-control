import { useMemo, useState } from "react";
import { ACCOUNTING } from "../../../src/engine/masterdata";
import { INVESTMENT_CASES, applyScenario, cashFlow, metrics, type CaseMetrics, type ScenarioInput } from "../../../src/engine/investments";
import { getModel } from "../model";
import { EChart } from "../components/EChart";
import { ChartCard, DataTable } from "../components/ChartCard";
import { barOption } from "../components/charts";
import { pct, share, signedUsdM, usdMn } from "../format";
import type { ChartTheme } from "../theme";

const PRICE = [{ v: 0.6, l: "Tokens 40% cheaper" }, { v: 1, l: "Token prices as forecast" }, { v: 1.5, l: "Tokens 50% dearer" }];
const ADOPTION = [{ v: 0.7, l: "Adoption 30% lower" }, { v: 1, l: "Adoption as forecast" }, { v: 1.15, l: "Adoption 15% higher" }];

const irrText = (k: CaseMetrics) => (k.irr === null ? "n/a" : k.irr > 1 ? "above 100%" : share(k.irr));
const paybackText = (k: CaseMetrics) => (k.payback === null ? "not within 5 years" : `${k.payback.toFixed(1)} years`);

export function Investments({ theme }: { theme: ChartTheme }) {
  const m = getModel();
  const [s, setS] = useState<ScenarioInput>({ tokenPrice: 1, adoption: 1 });
  const [caseId, setCaseId] = useState(INVESTMENT_CASES[0]!.id);
  const rows = useMemo(() => INVESTMENT_CASES.map((c) => {
    const current = applyScenario(m.caseActuals.get(c.id)!, s);
    return { c, current, plan: metrics(c.plan), now: metrics(current) };
  }), [m, s]);
  const sel = rows.find((r) => r.c.id === caseId)!;
  const fmtM = (v: number) => `${v < 0 ? "−" : ""}$${Math.abs(v).toFixed(0)}M`;

  return (
    <div className="main">
      <section className="page-intro">
        <h2>Investment cases: approved against current view</h2>
        <p className="muted">
          Each AI investment was approved on a business case. The current view replaces the plan with actuals to November 2026 and the forecast for 2027, holding 2027 flat for
          2028 and 2029. Cash basis: builds count when paid, not when amortised; the commitment shortfall sits in 2026 when provided for (paid March 2027). NPV at a {share(ACCOUNTING.waccRate)} cost of capital, year-end discounting.
        </p>
      </section>

      <section className="card">
        <header className="card-head">
          <div>
            <h3>Scenario on the years still open (2027 onwards)</h3>
            <p className="muted">Token price moves token cost; adoption moves benefits and token volume together.</p>
          </div>
        </header>
        <div className="card-controls">
          <select aria-label="Token price" value={s.tokenPrice} onChange={(e) => setS({ ...s, tokenPrice: Number(e.target.value) })}>{PRICE.map((p) => <option key={p.v} value={p.v}>{p.l}</option>)}</select>
          <select aria-label="Adoption" value={s.adoption} onChange={(e) => setS({ ...s, adoption: Number(e.target.value) })}>{ADOPTION.map((p) => <option key={p.v} value={p.v}>{p.l}</option>)}</select>
        </div>
        <DataTable
          header={["Case", "Approved", "NPV, business case", "NPV, current view", "Change", "IRR now", "Payback now", "5-year cash, now"]}
          rows={rows.map((r) => [r.c.name, r.c.approved, usdMn(r.plan.npv), usdMn(r.now.npv), signedUsdM(Math.round((r.now.npv - r.plan.npv) * 100)), irrText(r.now), paybackText(r.now), usdMn(r.now.total)])}
          numeric={[2, 3, 4, 5, 6, 7]}
          csvName="investment-cases.csv"
        />
      </section>

      <ChartCard
        title="Cash flow by year: business case against current view"
        subtitle="USD millions: benefits less token cost, other run cost and one-off costs"
        controls={<select aria-label="Investment case" value={caseId} onChange={(e) => setCaseId(e.target.value)}>{INVESTMENT_CASES.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>}
        table={{
          header: ["Year", "Business case", "Current view", "Benefits now", "Token cost now", "Other run cost now", "One-off now"],
          rows: sel.current.map((y, i) => [y.year, (cashFlow(sel.c.plan[i]!) / 1e6).toFixed(2), (cashFlow(y) / 1e6).toFixed(2), (y.benefits / 1e6).toFixed(2), (y.tokenCost / 1e6).toFixed(2), (y.otherRunCost / 1e6).toFixed(2), (y.oneOff / 1e6).toFixed(2)]),
          numeric: [1, 2, 3, 4, 5, 6],
          csvName: `cash-flow-${caseId}.csv`,
        }}
      >
        <EChart height={300} label={`Grouped bars of yearly cash flow for ${sel.c.name}, business case against current view.`} option={barOption(theme, sel.current.map((y) => String(y.year)), [
          { name: "Business case", color: theme.neutral, values: sel.c.plan.map((y) => cashFlow(y) / 1e6) },
          { name: "Current view", color: theme.cat[0]!, values: sel.current.map((y) => cashFlow(y) / 1e6) },
        ], fmtM)} />
      </ChartCard>

      <section className="card">
        <h3>Post-investment review, 2025 and 2026</h3>
        <DataTable
          header={["Case", "Benefits: plan", "Benefits: actual", "Token cost: plan", "Token cost: actual", "Other cost: plan", "Other cost: actual"]}
          rows={rows.map((r) => {
            const p = r.c.plan.slice(0, 2);
            const a = (m.caseActuals.get(r.c.id) ?? []).slice(0, 2);
            const t = (xs: typeof p, f: (y: (typeof p)[number]) => number) => xs.reduce((acc, y) => acc + f(y), 0);
            const pb = t(p, (y) => y.benefits), ab = t(a, (y) => y.benefits);
            const pt = t(p, (y) => y.tokenCost), at = t(a, (y) => y.tokenCost);
            const po = t(p, (y) => y.otherRunCost + y.oneOff), ao = t(a, (y) => y.otherRunCost + y.oneOff);
            return [r.c.name, usdMn(pb), `${usdMn(ab)} (${pct((ab - pb) / pb)})`, usdMn(pt), `${usdMn(at)} (${pct((at - pt) / pt)})`, usdMn(po), `${usdMn(ao)} (${pct((ao - po) / po)})`];
          })}
          numeric={[1, 2, 3, 4, 5, 6]}
          csvName="post-investment-review.csv"
        />
        <p className="muted small">
          Coding agents: benefits are the engineering cost avoided for the same output, not the headcount reduction, so the case is credited only with what agents deliver.
          Coding agents' token cost runs far above plan: the plan assumed light use per task, while agents loop, retry and read whole code bases. The service agent and
          document processing came in below plan on tokens after model routing, but their other run cost (shared platform and team) is higher than planned.
        </p>
      </section>
    </div>
  );
}
