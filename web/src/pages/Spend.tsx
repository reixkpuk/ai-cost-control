import { useMemo, useState } from "react";
import { LAST_ACTUAL, MONTHS } from "../../../src/engine/period";
import { BUSINESS_UNITS, CATEGORIES, COMMITMENT, VENDORS } from "../../../src/engine/masterdata";
import { actualMonths, budgetByCategoryYear, commitmentStatus, shadowInMonth, showbackByBu, showbackByUseCase, spendByCategory, spendByCategoryYear, tagCoverage, untaggedInMonth } from "../../../src/engine/figures";
import { useCaseName } from "../../../src/engine/model";
import { getModel } from "../model";
import { EChart } from "../components/EChart";
import { ChartCard, DataTable } from "../components/ChartCard";
import { StatTile } from "../components/StatTile";
import { barOption, lineOption } from "../components/charts";
import { monthLabel, pct, share, signedUsdM, usdM } from "../format";
import { useNarrow, type ChartTheme } from "../theme";

const YEARS = [2025, 2026, 2027];

export function Spend({ theme }: { theme: ChartTheme }) {
  const m = getModel();
  const narrow = useNarrow();
  const [year, setYear] = useState(2026);
  const scope = { year };
  const yearLabel = year === 2026 ? "FY2026 (11 actual + 1 forecast month)" : year === 2027 ? "FY2027 forecast" : "FY2025 actual";

  const stacked = useMemo(() => CATEGORIES.map((c, i) => ({ name: c.name, color: theme.cat[i]!, values: MONTHS.map((mo) => spendByCategory(m, mo, c.id) / 100 / 1e6) })), [m, theme]);
  const tagging = useMemo(() => actualMonths.map((mo) => ({ mo, cov: tagCoverage(m, mo), untagged: untaggedInMonth(m, mo), shadow: shadowInMonth(m, mo) })), [m]);
  const byUc = useMemo(() => showbackByUseCase(m, scope), [m, year]);
  const byBu = useMemo(() => showbackByBu(m, scope), [m, year]);
  const commit = commitmentStatus(m);
  const fmtM = (v: number) => `$${v.toFixed(1)}M`;
  const total = byUc.reduce((a, r) => a + r.total, 0);

  return (
    <div className="main">
      <section className="page-intro">
        <h2>Spend tracking: one taxonomy, every cent to a use case</h2>
        <p className="muted">
          AI cost arrives through five doors: vendor invoices, the cloud bill, SaaS accounts payable, payroll and expense claims. Each line is classified into six categories
          and tagged to a use case. Untagged cost follows the tagged split of the same vendor; the shared platform follows token use; nothing is left unallocated.
        </p>
      </section>

      <div className="tiles">
        <StatTile label={`Tagged to a use case, ${monthLabel(LAST_ACTUAL)}`} value={share(tagging.at(-1)!.cov)} delta={`from ${share(tagging[0]!.cov)} in Jan 2025`} direction="up" tone="good" note="Tagging policy enforced at the AI gateway and in procurement" />
        <StatTile label={`Untagged, allocated by rule, ${monthLabel(LAST_ACTUAL)}`} value={usdM(tagging.at(-1)!.untagged, 2)} note="Follows the tagged split of the same vendor" />
        <StatTile label="Shadow AI found, FY2026 YTD" value={usdM(tagging.filter((x) => x.mo >= "2026-01").reduce((a, x) => a + x.shadow, 0), 2)} note="Approved-tools policy from May 2026 cut it by about two thirds" />
        <StatTile label="Model vendor A commitment" value={`${share(commit.drawnActual / commit.commit)} used`} delta={`after ${commit.monthsActual} of ${commit.months} months; shortfall ${usdM(commit.shortfall, 2)} expected`} tone="bad" note={`${usdM(commit.commit)} take-or-pay, ${monthLabel(COMMITMENT.from)} to ${monthLabel(COMMITMENT.to)}`} />
      </div>

      <ChartCard
        title="Monthly AI spend by category"
        subtitle="USD millions. Actuals to November 2026, then forecast. The November spike is the commitment shortfall provision."
        table={{
          header: ["Month", ...CATEGORIES.map((c) => c.name), "Total"],
          rows: MONTHS.map((mo, j) => [monthLabel(mo), ...stacked.map((s) => s.values[j]!.toFixed(2)), stacked.reduce((a, s) => a + s.values[j]!, 0).toFixed(2)]),
          numeric: [1, 2, 3, 4, 5, 6, 7],
          csvName: "ai-spend-by-category.csv",
        }}
      >
        <EChart height={320} label="Stacked monthly bars of AI spend by category, 2025 to 2027." option={barOption(theme, MONTHS.map(monthLabel), stacked, fmtM, { stacked: true, markAt: monthLabel(LAST_ACTUAL), markLabel: "Last actual", narrow })} />
      </ChartCard>

      <div className="grid-2">
        <ChartCard
          title="Tagging coverage"
          subtitle="Share of AI spend (shadow AI excluded) that carries a use-case tag"
          table={{ header: ["Month", "Tagged", "Untagged USD", "Shadow AI USD"], rows: tagging.map((x) => [monthLabel(x.mo), share(x.cov, 1), usdM(x.untagged, 2), usdM(x.shadow, 3)]), numeric: [1, 2, 3], csvName: "tagging-coverage.csv", csvRows: tagging.map((x) => [x.mo, x.cov.toFixed(4), (x.untagged / 100).toFixed(2), (x.shadow / 100).toFixed(2)]) }}
        >
          <EChart height={260} label="Line chart of tagging coverage rising from about 74 to 96 percent." option={lineOption(theme, actualMonths, [{ name: "Tagged share", color: theme.cat[0]!, values: tagging.map((x) => Math.round(x.cov * 1000) / 10) }], (v) => `${v}%`, undefined, { min: 50 })} />
        </ChartCard>
        <ChartCard
          title="Commitment drawdown, Model vendor A"
          subtitle={`Cumulative spend against the ${usdM(commit.commit)} take-or-pay commitment`}
          table={{ header: ["Month", "Drawn", "Cumulative", "Status"], rows: m.commitment.map((c) => [monthLabel(c.month), usdM(c.drawn, 2), usdM(c.cumulative, 2), c.isActual ? "Actual" : "Forecast"]), numeric: [1, 2], csvName: "commitment.csv" }}
        >
          <EChart height={260} label="Line chart of cumulative drawdown against a flat commitment line, ending short of it." option={lineOption(theme, m.commitment.map((c) => c.month), [
            { name: "Cumulative drawdown", color: theme.cat[0]!, values: m.commitment.map((c) => c.cumulative / 100 / 1e6) },
            { name: "Commitment", color: theme.neutral, values: m.commitment.map(() => commit.commit / 100 / 1e6), dashed: true },
          ], fmtM, LAST_ACTUAL, { min: 0 })} />
        </ChartCard>
      </div>

      <section className="card">
        <header className="card-head">
          <div>
            <h3>Showback: who uses the AI money</h3>
            <p className="muted">{yearLabel}. The cost each use case carries, built up from tagged cost, its share of untagged cost and of the shared platform.</p>
          </div>
          <div className="card-actions">
            <select aria-label="Year" value={year} onChange={(e) => setYear(Number(e.target.value))}>
              {YEARS.map((y) => <option key={y} value={y}>FY{y}</option>)}
            </select>
          </div>
        </header>
        <DataTable
          header={["Use case", "Tagged", "Untagged, by rule", "Shared platform", "Shadow AI", "Total", "Share"]}
          rows={[...byUc.map((r) => [useCaseName(r.useCase), usdM(r.tagged, 2), usdM(r.byRule, 2), usdM(r.platform, 2), usdM(r.shadow, 2), usdM(r.total, 2), share(r.total / total)]), ["Total", usdM(byUc.reduce((a, r) => a + r.tagged, 0), 2), usdM(byUc.reduce((a, r) => a + r.byRule, 0), 2), usdM(byUc.reduce((a, r) => a + r.platform, 0), 2), usdM(byUc.reduce((a, r) => a + r.shadow, 0), 2), usdM(total, 2), "100%"]]}
          numeric={[1, 2, 3, 4, 5, 6]}
          csvName="showback-use-case.csv"
          emphasize={(r) => r[0] === "Total"}
        />
        <h3 style={{ marginTop: 16 }}>By business unit</h3>
        <DataTable
          header={["Business unit", "Employees", "AI cost", "Per employee per month"]}
          rows={byBu.map((b) => [b.name, b.employees.toLocaleString("en-US"), usdM(b.total, 2), `$${(b.total / 100 / b.employees / 12).toFixed(2)}`])}
          numeric={[1, 2, 3]}
          csvName="showback-business-unit.csv"
        />
        <p className="muted small">The knowledge assistant and office copilot seats are shared by everyone, so they are split by employees. Fraud models use no tokens and carry none of the shared platform (disclosed simplification).</p>
      </section>

      <section className="card">
        <h3>Budget against actual and forecast, {yearLabel}</h3>
        <DataTable
          header={["Category", "Spend", "Budget", "Variance", "Variance %"]}
          rows={[...CATEGORIES.map((c) => {
            const a = spendByCategoryYear(m, scope, c.id);
            const b = budgetByCategoryYear(m, scope, c.id);
            return [c.name, usdM(a, 2), usdM(b, 2), signedUsdM(a - b, 2), b ? pct((a - b) / b) : "no budget"];
          })]}
          numeric={[1, 2, 3, 4]}
          csvName="budget-variance.csv"
        />
        <p className="muted small">A positive variance is spend above budget. Shadow AI has no budget by definition.</p>
      </section>

      <section className="card">
        <h3>Cost taxonomy</h3>
        <DataTable
          header={["Category", "What drives it", "Where finance finds it", "Vendors"]}
          rows={CATEGORIES.map((c) => [c.name, c.driver, c.source, VENDORS.filter((v) => v.category === c.id).map((v) => v.name).join("; ")])}
          csvName="taxonomy.csv"
        />
        <p className="muted small">{BUSINESS_UNITS.length} business units, 7 use cases. Every vendor is imagined.</p>
      </section>
    </div>
  );
}
