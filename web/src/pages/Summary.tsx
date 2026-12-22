import { useMemo } from "react";
import { LAST_ACTUAL, MONTHS } from "../../../src/engine/period";
import { agentAttributable, budget, budgetInMonth, commitmentStatus, engineeringMonth, netBenefit, spend, spendInMonth, tagCoverage, unitCosts } from "../../../src/engine/figures";
import { getModel } from "../model";
import { EChart } from "../components/EChart";
import { ChartCard } from "../components/ChartCard";
import { ExplainCard } from "../components/ExplainCard";
import { StatTile } from "../components/StatTile";
import { lineOption } from "../components/charts";
import { monthLabel, pct, share, signedUsdM, usd2, usdM } from "../format";
import type { ChartTheme } from "../theme";

export function Summary({ theme, go }: { theme: ChartTheme; go: (page: string) => void }) {
  const m = getModel();
  const f = useMemo(() => {
    const fy26 = spend(m, { year: 2026 });
    const bud26 = budget(m, { year: 2026 });
    const fy27 = spend(m, { year: 2027 });
    const bud27 = budget(m, { year: 2027 });
    const nb26 = netBenefit(m, { year: 2026 });
    const nb27 = netBenefit(m, { year: 2027 });
    const eng = engineeringMonth(m, LAST_ACTUAL);
    const cov0 = tagCoverage(m, "2025-01");
    const cov = tagCoverage(m, LAST_ACTUAL);
    const commit = commitmentStatus(m);
    const csa = unitCosts(m, LAST_ACTUAL).find((u) => u.useCase === "UC-CSA")!;
    const attr26 = agentAttributable(m, { year: 2026 });
    return { fy26, bud26, fy27, bud27, nb26, nb27, eng, cov0, cov, commit, csa, attr26 };
  }, [m]);

  const trend = useMemo(() => {
    const actual = MONTHS.map((mo) => (mo <= LAST_ACTUAL ? spendInMonth(m, mo) / 100 / 1e6 : null));
    const fc = MONTHS.map((mo) => (mo >= LAST_ACTUAL ? spendInMonth(m, mo) / 100 / 1e6 : null));
    const bud = MONTHS.map((mo) => budgetInMonth(m, mo) / 100 / 1e6);
    return { actual, fc, bud };
  }, [m]);

  const fmtM = (v: number) => `$${v.toFixed(1)}M`;
  const over26 = f.fy26 - f.bud26;

  return (
    <div className="main">
      <section className="page-intro">
        <h2>Where the AI money goes, and whether it pays back</h2>
        <p className="muted">
          One reconciled view of AI cost at Example Inc: every model invoice, seat, GPU hour, platform tool and AI team salary, tagged to a use case and a business unit,
          set against the savings that finance can actually bank. Actuals to {monthLabel(LAST_ACTUAL)}, forecast to December 2027.
        </p>
      </section>

      <div className="tiles">
        <StatTile label="AI spend FY2026 (11 actual + 1 forecast month)" value={usdM(f.fy26)} delta={`${signedUsdM(over26)} vs budget (${pct(over26 / f.bud26)})`} direction={over26 > 0 ? "up" : "down"} tone={over26 > 0 ? "bad" : "good"} />
        <StatTile label="Net AI benefit FY2026, cost view" value={signedUsdM(f.nb26.net)} delta={`FY2027 forecast ${signedUsdM(f.nb27.net)}`} tone={f.nb27.net > 0 ? "good" : "bad"} note="Hard savings and cost avoidance, less all AI spend and one-off costs" />
        <StatTile label={`AI spend tagged to a use case, ${monthLabel(LAST_ACTUAL)}`} value={share(f.cov)} delta={`from ${share(f.cov0)} in Jan 2025`} direction="up" tone="good" />
        <StatTile label={`Coding agents' net output, ${monthLabel(LAST_ACTUAL)}`} value={`${Math.round(f.eng.agentNetFte)} FTE`} delta={`${share(f.eng.agentShare)} of merged pull requests`} note="After the developer time spent reviewing and fixing agent work" />
      </div>

      <ChartCard
        title="Monthly AI spend: actual, forecast and budget"
        subtitle="All six cost categories, USD millions. Spend rises faster than budget because token usage outgrew the plan."
        table={{
          header: ["Month", "Actual", "Forecast", "Budget"],
          rows: MONTHS.map((mo, i) => [monthLabel(mo), trend.actual[i] === null ? "" : trend.actual[i]!.toFixed(2), mo > LAST_ACTUAL ? trend.fc[i]!.toFixed(2) : "", trend.bud[i]!.toFixed(2)]),
          numeric: [1, 2, 3],
          csvName: "ai-spend-monthly.csv",
        }}
      >
        <EChart
          height={300}
          label="Line chart of monthly AI spend, actual to November 2026 and forecast to December 2027, against budget."
          option={lineOption(theme, MONTHS, [
            { name: "Actual", color: theme.cat[0]!, values: trend.actual },
            { name: "Forecast", color: theme.cat[0]!, values: trend.fc, dashed: true },
            { name: "Budget", color: theme.neutral, values: trend.bud },
          ], fmtM, LAST_ACTUAL, { min: 0 })}
        />
      </ChartCard>

      <ExplainCard />

      <section className="card">
        <h3>Messages for management</h3>
        <ol className="messages">
          <li>
            <strong>AI spend will end FY2026 {signedUsdM(over26)} over budget</strong> ({usdM(f.fy26)} against {usdM(f.bud26)}). Token usage grew faster than prices fell;
            seats and the platform team are under budget. FY2027 forecast is {usdM(f.fy27)} against a budget of {usdM(f.bud27)}.{" "}
            <button type="button" className="linkish" onClick={() => go("spend")}>Spend tracking</button>
          </li>
          <li>
            <strong>Headcount savings are not all AI savings.</strong> FY2026 engineering headcount cuts saved {usdM(f.nb26.engineeringCuts)}, but agent output
            explains only {usdM(f.attr26)}: the other {usdM(f.nb26.engineeringCuts - f.attr26)} came from delivering less work, and is not credited to AI.{" "}
            <button type="button" className="linkish" onClick={() => go("savings")}>Savings</button>
          </li>
          <li>
            <strong>An agent-written pull request costs {usd2(f.eng.agentPrCost.total)} fully loaded, against {usd2(f.eng.humanPrCost)} for a developer.</strong> Tokens are only{" "}
            {usd2(f.eng.agentPrCost.tokens)} of it; most of the cost is the developer who reviews and fixes the work.{" "}
            <button type="button" className="linkish" onClick={() => go("agents")}>Agents vs developers</button>
          </li>
          <li>
            <strong>The Model vendor A commitment will fall short by {usdM(f.commit.shortfall, 2)}</strong>, because model routing moved traffic to cheaper models. The shortfall is provided for in {monthLabel(LAST_ACTUAL)} (IAS 37).
            The customer service agent costs {usd2(f.csa.costPerTask)} per conversation against {usd2(f.csa.alternative!)} at the outsourced contact centre.{" "}
            <button type="button" className="linkish" onClick={() => go("method")}>Accounting</button>
          </li>
          <li>
            <strong>Soft savings stay out of every total.</strong> The knowledge assistant claims {usdM(f.nb26.soft)} of employee time saved in FY2026; no budget line changed, so it is reported but never counted.
          </li>
        </ol>
      </section>
    </div>
  );
}
