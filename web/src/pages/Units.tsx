import { useMemo } from "react";
import { LAST_ACTUAL, MONTHS } from "../../../src/engine/period";
import { COMPANY } from "../../../src/engine/masterdata";
import { spend, tokenEconomics, unitCosts } from "../../../src/engine/figures";
import { useCaseName } from "../../../src/engine/model";
import { getModel } from "../model";
import { EChart } from "../components/EChart";
import { ChartCard, DataTable } from "../components/ChartCard";
import { StatTile } from "../components/StatTile";
import { lineOption } from "../components/charts";
import { int, monthLabel, usd2 } from "../format";
import type { ChartTheme } from "../theme";

export function Units({ theme }: { theme: ChartTheme }) {
  const m = getModel();
  const series = useMemo(() => MONTHS.filter((mo) => mo >= "2025-02").map((mo) => ({ mo, ...tokenEconomics(m, mo) })), [m]);
  const units = useMemo(() => unitCosts(m, LAST_ACTUAL), [m]);
  const first = series.find((x) => x.mo === "2025-06")!;
  const last = series.find((x) => x.mo === LAST_ACTUAL)!;
  const perEmployee = spend(m, { year: 2026 }) / 100 / COMPANY.employees / 12;

  return (
    <div className="main">
      <section className="page-intro">
        <h2>Unit economics: what a unit of AI work costs</h2>
        <p className="muted">
          Price per token keeps falling, yet the bill keeps rising: cheaper tokens invite more use. Management needs cost per unit of work, fully allocated, next to what the same
          unit costs without AI.
        </p>
      </section>

      <div className="tiles">
        <StatTile label={`Price paid per million tokens, ${monthLabel(LAST_ACTUAL)}`} value={usd2(last.pricePerM)} delta={`from ${usd2(first.pricePerM)} in Jun 2025`} direction="down" tone="good" note="Vendor price cuts and model routing" />
        <StatTile label="Tokens used per month" value={`${last.tokensB.toFixed(0)} billion`} delta={`${(last.tokensB / first.tokensB).toFixed(0)}x June 2025`} direction="up" />
        <StatTile label="Monthly token bill" value={`$${(last.cost / 100 / 1e6).toFixed(2)}M`} delta={`${(last.cost / first.cost).toFixed(0)}x June 2025`} direction="up" tone="bad" note="Volume grew faster than price fell" />
        <StatTile label="AI cost per employee per month, FY2026" value={usd2(perEmployee)} note={`${COMPANY.employees.toLocaleString("en-US")} employees`} />
      </div>

      <div className="grid-2">
        <ChartCard
          title="Price paid per million tokens"
          subtitle="Blended across models and use cases, USD"
          table={{ header: ["Month", "Price per 1M tokens", "Tokens (billions)", "Token cost"], rows: series.map((x) => [monthLabel(x.mo), usd2(x.pricePerM), x.tokensB.toFixed(1), `$${int(x.cost / 100)}`]), numeric: [1, 2, 3], csvName: "token-economics.csv" }}
        >
          <EChart height={260} label="Line chart of the blended price per million tokens, falling over time." option={lineOption(theme, series.map((x) => x.mo), [{ name: "Price per 1M tokens", color: theme.cat[0]!, values: series.map((x) => Math.round(x.pricePerM * 100) / 100) }], (v) => `$${v}`, LAST_ACTUAL, { min: 0 })} />
        </ChartCard>
        <ChartCard
          title="Tokens used per month"
          subtitle="Billions of tokens, all use cases"
          table={{ header: ["Month", "Tokens (billions)"], rows: series.map((x) => [monthLabel(x.mo), x.tokensB.toFixed(1)]), numeric: [1], csvName: "tokens.csv" }}
        >
          <EChart height={260} label="Line chart of monthly token volume, rising steeply." option={lineOption(theme, series.map((x) => x.mo), [{ name: "Tokens (billions)", color: theme.cat[1]!, values: series.map((x) => Math.round(x.tokensB * 10) / 10) }], (v) => `${v}B`, LAST_ACTUAL, { min: 0 })} />
        </ChartCard>
      </div>

      <section className="card">
        <h3>Cost per unit of work, {monthLabel(LAST_ACTUAL)}</h3>
        <p className="muted">Fully allocated AI cost (own cost, share of untagged cost and of the shared platform) divided by units delivered.</p>
        <DataTable
          header={["Use case", "Unit", "Units", "AI cost per unit", "Without AI", "Alternative"]}
          rows={units.map((u) => [useCaseName(u.useCase), u.unit, int(u.tasks), usd2(u.costPerTask), u.alternative === null ? "–" : usd2(u.alternative), u.alternativeLabel])}
          numeric={[2, 3, 4]}
          csvName="unit-costs.csv"
        />
        <p className="muted small">
          Coding agents: fully loaded cost of a merged agent pull request (tokens, agent platform, and the developer time to review and fix it) against a developer-written one.
          Sales copilot and knowledge assistant have no measured alternative: their benefit is soft until a budget line changes.
        </p>
      </section>
    </div>
  );
}
