import { useMemo } from "react";
import { ACCOUNTING, COMMITMENT } from "../../../src/engine/masterdata";
import { getModel } from "../model";
import { EChart } from "../components/EChart";
import { ChartCard, DataTable } from "../components/ChartCard";
import { barOption } from "../components/charts";
import { monthLabel, share, usd, usdM } from "../format";
import type { ChartTheme } from "../theme";

const YEARS = [2025, 2026, 2027];

export function Method({ theme }: { theme: ChartTheme }) {
  const m = getModel();
  const cap = useMemo(() => YEARS.map((y) => {
    const r = m.capitalisation.filter((c) => c.month.startsWith(String(y)));
    const s = (f: (x: (typeof r)[number]) => number) => r.reduce((a, x) => a + f(x), 0);
    return {
      y, cash: s((x) => x.cashSaving), ebitda: s((x) => x.ebitdaSaving), baselineCap: s((x) => x.baselineCapitalised),
      capLabour: s((x) => x.capitalisedLabour), capAgent: s((x) => x.capitalisedAgent),
    };
  }), [m]);
  const fmtM = (v: number) => `$${v.toFixed(0)}M`;

  return (
    <div className="main">
      <section className="page-intro">
        <h2>Accounting and method</h2>
        <p className="muted">IFRS treatment that changes the numbers management sees, the control checks behind every page, and how the model is built.</p>
      </section>

      <ChartCard
        title="Agents replace capitalised labour: the EBITDA saving is smaller than the cash saving"
        subtitle={`USD millions. ${share(ACCOUNTING.developmentShare)} of engineering effort is on development-phase projects and is capitalised under IAS 38. Fewer developers means less capitalised cost, so part of the saving leaves the balance sheet, not the P&L.`}
        table={{
          header: ["Year", "Cash saving", "EBITDA saving", "Capitalised without agents", "Capitalised labour", "Capitalised agent cost"],
          rows: cap.map((c) => [c.y, usdM(c.cash), usdM(c.ebitda), usdM(c.baselineCap), usdM(c.capLabour), usdM(c.capAgent, 2)]),
          numeric: [1, 2, 3, 4, 5],
          csvName: "capitalisation-effect.csv",
        }}
      >
        <EChart height={280} label="Grouped bars of cash saving and EBITDA saving by year." option={barOption(theme, YEARS.map(String), [
          { name: "Cash saving", color: theme.cat[0]!, values: cap.map((c) => c.cash / 100 / 1e6) },
          { name: "EBITDA saving", color: theme.cat[1]!, values: cap.map((c) => c.ebitda / 100 / 1e6) },
        ], fmtM)} />
      </ChartCard>

      <section className="card">
        <h3>Accounting policies applied</h3>
        <DataTable
          header={["Item", "Treatment", "Reference"]}
          rows={[
            ["Model API tokens used in operations", "Expense as used", "IAS 1 / Conceptual Framework"],
            ["Agent tokens and sandboxes used on development-phase projects", `Capitalised with the asset, ${share(ACCOUNTING.developmentShare)} by time tracking`, "IAS 38.66(a): materials and services consumed"],
            ["Developer time on development-phase projects", "Capitalised; research phase and maintenance expensed", "IAS 38.54, 38.57, 38.66(b)"],
            ["AI seat licences (coding assistant, office copilot)", "Expensed: general tools, not directly attributable to one asset", "IAS 38.67, company policy"],
            ["Configuring a SaaS AI tool the company does not control", "Expensed as incurred", "IFRIC agenda decision, April 2021"],
            ["Customer service agent and document processing builds", "Capitalised, amortised over 36 months from go-live", "IAS 38.57, 38.97"],
            ["Agent platform integration and guardrails build", "Capitalised: code the company controls, amortised over 36 months", "IAS 38.57; unlike SaaS configuration"],
            ["Voluntary redundancy, 18 QA roles", "Provision when the offer can no longer be withdrawn (September 2026)", "IAS 19.165(a), 19.166"],
            ["Take-or-pay shortfall, Model vendor A", "Onerous contract provision for the unavoidable cost, November 2026", "IAS 37.66-68"],
          ]}
          csvName="accounting-policies.csv"
        />
      </section>

      <section className="card">
        <h3>Provisions roll-forward</h3>
        <DataTable
          header={["Month", "Provision", "Opening", "Charge", "Utilised", "Closing"]}
          rows={m.provisions.map((p) => [monthLabel(p.month), p.provision, usd(p.opening), usd(p.charge), usd(p.utilised), usd(p.closing)])}
          numeric={[2, 3, 4, 5]}
          csvName="provisions.csv"
        />
        <p className="muted small">The commitment runs {monthLabel(COMMITMENT.from)} to {monthLabel(COMMITMENT.to)}; the shortfall is paid in March 2027.</p>
      </section>

      <section className="card">
        <h3>Control checks</h3>
        <DataTable
          header={["Check", "What is tested", "Expected", "Actual", "Result"]}
          rows={m.controls.map((c) => [c.id, c.description, usd(c.expected), usd(c.actual), c.passed ? "Ties" : "FAILS"])}
          numeric={[2, 3]}
          csvName="controls.csv"
        />
        <p className="muted small">The data build stops if any check fails, so a broken number never reaches this page or the CSV files.</p>
      </section>

      <section className="card">
        <h3>How the model works</h3>
        <dl className="facts">
          <dt>Company</dt><dd>Example Inc, imagined: 20,000 employees, USD, IFRS. Vendors are "Model vendor A" and so on; every price is invented.</dd>
          <dt>Months</dt><dd>Actuals January 2025 to November 2026 with seeded noise; forecast December 2026 to December 2027 from the same drivers without noise.</dd>
          <dt>Usage</dt><dd>Tasks follow an adoption curve per use case; tokens = tasks x tokens per task; cost = tokens x price per million by model tier. Model routing moves simple requests to small models from March 2026.</dd>
          <dt>Engineering</dt><dd>8 teams. Agent pull requests need attempts (acceptance rises from 55% to 80%), review (2.5 to 1.5 hours) and rework. Human output = time left after review and rework, at 10 PRs per developer a month.</dd>
          <dt>Showback</dt><dd>Tagged cost to its use case; untagged cost by the tagged split of the same vendor and month; the shared platform by token share; use cases to business units; shared tools by employees.</dd>
          <dt>Savings</dt><dd>Engineering credited only with the cost of the same output without agents, less actual labour. Hard and avoidance count; soft never does.</dd>
          <dt>Budget</dt><dd>The plan model times a factor per category and year, so variances show where plans were wrong (token usage above plan, seats below).</dd>
          <dt>Explain this result</dt><dd>The Summary explanation only puts the engine's figures into words. Each point cites its facts, and an explanation with a number that is not a cited fact is rejected, whether it was prepared or written by Claude. The wording itself is not tested, so the sources are listed under each point.</dd>
          <dt>Money</dt><dd>Integer cents throughout; splits use largest-remainder allocation so parts add up to the cent.</dd>
        </dl>
      </section>
    </div>
  );
}
