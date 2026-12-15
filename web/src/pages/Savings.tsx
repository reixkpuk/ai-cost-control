import { useMemo, useState } from "react";
import { agentAttributable, netBenefit, savingsByInitiative } from "../../../src/engine/figures";
import { useCaseName } from "../../../src/engine/model";
import { getModel } from "../model";
import { EChart } from "../components/EChart";
import { ChartCard, DataTable } from "../components/ChartCard";
import { StatTile } from "../components/StatTile";
import { bridgeOption } from "../components/charts";
import { signedUsdM, usdM } from "../format";
import { useNarrow, type ChartTheme } from "../theme";

const YEARS = [2025, 2026, 2027];

export function Savings({ theme }: { theme: ChartTheme }) {
  const m = getModel();
  const narrow = useNarrow();
  const [year, setYear] = useState(2026);
  const scope = { year };
  const nb = useMemo(() => netBenefit(m, scope), [m, year]);
  const reg = useMemo(() => savingsByInitiative(m, scope), [m, year]);
  const attr = agentAttributable(m, scope);
  const label = year === 2026 ? "FY2026 (11 actual + 1 forecast month)" : year === 2027 ? "FY2027 forecast" : "FY2025 actual";
  const bars = [
    { label: narrow ? "Headcount savings" : "Engineering headcount savings (hard)", value: nb.engineeringCuts / 100 / 1e6 },
    { label: narrow ? "Not from agents" : "Less: cuts not covered by agent output", value: nb.attributionAdjustment / 100 / 1e6 },
    { label: narrow ? "Other hard" : "Other hard savings (BPO contacts, documents)", value: nb.otherHard / 100 / 1e6 },
    { label: narrow ? "Avoidance" : "Cost avoidance (developer hires avoided)", value: nb.avoidance / 100 / 1e6 },
    { label: "Gross AI benefit", value: (nb.engineeringCuts + nb.attributionAdjustment + nb.otherHard + nb.avoidance) / 100 / 1e6, total: true },
    { label: narrow ? "AI spend" : "Less: all AI spend", value: -nb.aiSpend / 100 / 1e6 },
    { label: narrow ? "One-off costs" : "Less: one-off costs and amortisation", value: -nb.oneOff / 100 / 1e6 },
    { label: "Net AI benefit", value: nb.net / 100 / 1e6, total: true },
  ];
  const fmtM = (v: number) => `${v < 0 ? "−" : ""}$${Math.abs(v).toFixed(1)}M`;
  const sgnM = (v: number) => `${v > 0 ? "+" : v < 0 ? "−" : ""}$${Math.abs(v).toFixed(1)}M`;
  const sum = (f: (r: (typeof reg)[number]) => boolean) => reg.filter(f).reduce((a, r) => a + r.amount, 0);

  return (
    <div className="main">
      <section className="page-intro">
        <h2>Savings: only what finance can bank</h2>
        <p className="muted">
          Every claimed AI saving goes into one register, typed and staged. The net benefit counts hard savings and cost avoidance, restates engineering savings to what agent
          output explains, and takes off all AI spend and one-off costs. Soft savings are shown and never added.
        </p>
      </section>

      <div className="card-controls">
        <label className="role"><span className="small muted">Year</span>
          <select aria-label="Year" value={year} onChange={(e) => setYear(Number(e.target.value))}>{YEARS.map((y) => <option key={y} value={y}>FY{y}</option>)}</select>
        </label>
      </div>

      <div className="tiles">
        <StatTile label={`Net AI benefit, ${label}`} value={signedUsdM(nb.net)} tone={nb.net >= 0 ? "good" : "bad"} delta={nb.net >= 0 ? "AI pays for itself this year" : "AI costs more than it saves this year"} />
        <StatTile label="Hard savings, banked" value={usdM(sum((r) => r.type === "Hard" && r.status === "Banked"))} note="In the budget or forecast; the cost is gone" />
        <StatTile label="Engineering savings credited to agents" value={usdM(attr)} delta={`of ${usdM(nb.engineeringCuts)} headcount savings`} note="Cost of the same output without agents, less actual labour" />
        <StatTile label="Soft savings claimed, not counted" value={usdM(nb.soft)} note="Knowledge assistant time saved; no budget line changed" />
      </div>

      <ChartCard
        title={`From claimed savings to net AI benefit, ${label}`}
        subtitle={`USD millions, cost view before IAS 38 capitalisation. Blue raises the benefit, red lowers it, gray bars are totals. Memo: model routing and seat rightsizing saved ${usdM(nb.inAiSpend)}, already inside the lower AI spend, so not added again.`}
        table={{ header: ["Step", "USD millions"], rows: bars.map((b) => [b.label, b.value.toFixed(2)]), numeric: [1], csvName: `net-benefit-${year}.csv` }}
      >
        <EChart height={360} label="Bridge from engineering headcount savings to net AI benefit." option={bridgeOption(theme, bars, fmtM, sgnM, narrow)} />
      </ChartCard>

      <section className="card">
        <h3>Savings register, {label}</h3>
        <DataTable
          header={["ID", "Initiative", "Use case", "Type", "Status", "Value", "Evidence"]}
          rows={reg.map((r) => [r.id, r.name, useCaseName(r.useCase), r.type, r.status, usdM(r.amount, 2), r.evidence])}
          numeric={[5]}
          csvName={`savings-register-${year}.csv`}
        />
      </section>

      <section className="card">
        <h3>The rules</h3>
        <div className="rules">
          <div><h4>Hard</h4><p>A cost that existed and is gone: a contract ended, a position closed, an invoice reduced. It counts once the budget or forecast is reduced.</p></div>
          <div><h4>Cost avoidance</h4><p>A cost that would have come and did not: hires not made for more output. Counts, shown separately. Cuts in AI spend itself (model routing) are already in the lower AI bill and never added twice.</p></div>
          <div><h4>Soft</h4><p>Time saved that no budget line reflects. Reported to show adoption, never added to savings or to an investment case.</p></div>
          <div><h4>Identified</h4><p>An owner has an estimate. Not yet checked.</p></div>
          <div><h4>Validated</h4><p>Finance agreed the baseline and evidence; the action is approved.</p></div>
          <div><h4>Banked</h4><p>Budget or forecast reduced and, for past months, the cost actually gone.</p></div>
        </div>
      </section>
    </div>
  );
}
