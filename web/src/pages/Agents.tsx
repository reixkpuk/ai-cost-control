import { useMemo } from "react";
import { LAST_ACTUAL, MONTHS } from "../../../src/engine/period";
import { ENGINEERING, TEAMS } from "../../../src/engine/masterdata";
import { START_FTE, engineeringMonth } from "../../../src/engine/figures";
import { useCaseName } from "../../../src/engine/model";
import { getModel } from "../model";
import { EChart } from "../components/EChart";
import { ChartCard, DataTable } from "../components/ChartCard";
import { StatTile } from "../components/StatTile";
import { hStackOption, lineOption } from "../components/charts";
import { int, monthLabel, share, usd2 } from "../format";
import type { ChartTheme } from "../theme";

export function Agents({ theme }: { theme: ChartTheme }) {
  const m = getModel();
  const e = useMemo(() => engineeringMonth(m, LAST_ACTUAL), [m]);
  const path = useMemo(() => MONTHS.map((mo) => engineeringMonth(m, mo)), [m]);
  const teams = useMemo(() => TEAMS.map((t) => {
    const r = m.engineering.find((x) => x.month === LAST_ACTUAL && x.team === t.id)!;
    const fte = r.internalFte + r.contractorFte;
    const hourly = r.labourCost / 100 / fte / ENGINEERING.hoursPerFteMonth;
    const agentCost = r.agentPrs ? (r.tokenCost / 100 + r.agentPlatformCost / 100 + (r.reviewHours + r.reworkHours) * hourly) / r.agentPrs : 0;
    return { t, r, fte, agentCost, humanCost: r.labourCost / 100 / fte / ENGINEERING.humanPrsPerFte, netFte: r.baselineFte - fte };
  }), [m]);
  const register = m.agents.filter((a) => a.month === LAST_ACTUAL);
  const jan = path[0]!;
  const pr = e.agentPrCost;

  return (
    <div className="main">
      <section className="page-intro">
        <h2>Agents vs developers: track agents like a workforce</h2>
        <p className="muted">
          Every agent has an identity (its own API key and tags), an owner, an autonomy level and a monthly cost, just as a team member has a cost centre. Output is measured in
          merged pull requests; the developer time spent reviewing and fixing agent work is logged and charged to the agent.
        </p>
      </section>

      <div className="tiles">
        <StatTile label={`Agent pull request, fully loaded, ${monthLabel(LAST_ACTUAL)}`} value={usd2(pr.total)} delta={`developer-written: ${usd2(e.humanPrCost)}`} tone="good" note={`Tokens are ${share(pr.tokens / pr.total)} of it`} />
        <StatTile label="Share of merged pull requests by agents" value={share(e.agentShare)} delta={`acceptance rate ${share(e.agentPrs / e.attempts)}`} />
        <StatTile label="Net output of agents" value={`${Math.round(e.agentNetFte)} FTE`} delta={`gross ${Math.round(e.agentGrossFte)} FTE less ${Math.round(e.reviewFte)} FTE of review and rework`} />
        <StatTile label="Engineering headcount" value={`${Math.round(e.fte)} FTE`} delta={`from ${START_FTE} in Jan 2025`} direction="down" note="Contractor releases, attrition not backfilled, 18 QA roles" />
      </div>

      <ChartCard
        title="What a merged pull request costs"
        subtitle={`${monthLabel(LAST_ACTUAL)}, USD per merged pull request. Review and rework are priced at the loaded developer rate of ${usd2(e.hourly)} an hour.`}
        table={{
          header: ["Pull request", "Tokens", "Agent platform", "Review time", "Rework time", "Developer time", "Total"],
          rows: [["Agent-written", usd2(pr.tokens), usd2(pr.platform), usd2(pr.review), usd2(pr.rework), "–", usd2(pr.total)], ["Developer-written", "–", "–", "–", "–", usd2(e.humanPrCost), usd2(e.humanPrCost)]],
          numeric: [1, 2, 3, 4, 5, 6],
          csvName: "cost-per-pull-request.csv",
        }}
      >
        <EChart height={200} label="Horizontal stacked bars comparing the cost of an agent-written and a developer-written pull request." option={hStackOption(theme, ["Agent-written", "Developer-written"], [
          { name: "Tokens", color: theme.cat[0]!, values: [pr.tokens, 0] },
          { name: "Agent platform", color: theme.cat[1]!, values: [pr.platform, 0] },
          { name: "Review time", color: theme.cat[2]!, values: [pr.review, 0] },
          { name: "Rework time", color: theme.cat[3]!, values: [pr.rework, 0] },
          { name: "Developer time", color: theme.cat[4]!, values: [0, e.humanPrCost] },
        ], (v) => `$${Math.round(v)}`)} />
      </ChartCard>

      <ChartCard
        title="Headcount against the output it delivers"
        subtitle="FTE. 'Output in FTE' is merged pull requests at the January 2025 productivity of 10 a developer a month. The gap to headcount is what agents deliver."
        table={{
          header: ["Month", "Headcount", "Output in FTE", "Agents' net output"],
          rows: path.map((p) => [monthLabel(p.month), p.fte.toFixed(0), p.baselineFte.toFixed(0), p.agentNetFte.toFixed(0)]),
          numeric: [1, 2, 3],
          csvName: "headcount-vs-output.csv",
        }}
      >
        <EChart height={300} label="Lines of engineering headcount falling and output in FTE staying near 800." option={lineOption(theme, MONTHS, [
          { name: "Output in FTE", color: theme.cat[0]!, values: path.map((p) => Math.round(p.baselineFte)) },
          { name: "Headcount", color: theme.cat[1]!, values: path.map((p) => Math.round(p.fte)) },
          { name: "January 2025 level", color: theme.neutral, values: path.map(() => START_FTE), dashed: true },
        ], (v) => `${v}`, LAST_ACTUAL, { min: 400 })} />
      </ChartCard>

      <section className="card">
        <h3>Did agents replace the people who left? {monthLabel(LAST_ACTUAL)} against January 2025</h3>
        <DataTable
          header={["", "FTE"]}
          rows={[
            ["Contractors released", `−${int(e.releasedContractorFte)}`],
            ["Developer attrition not backfilled", `−${int(e.attritionFte)}`],
            ["Voluntary redundancy (manual QA)", `−${int(e.redundancyFte)}`],
            ["Headcount change", `−${int(START_FTE - e.fte)}`],
            ["Agents' net output", `+${int(e.agentNetFte)}`],
            ["Output change", `${e.baselineFte - jan.baselineFte >= 0 ? "+" : "−"}${int(Math.abs(e.baselineFte - jan.baselineFte))}`],
          ]}
          numeric={[1]}
          csvName="headcount-reconciliation.csv"
          emphasize={(r) => r[0] === "Headcount change" || r[0] === "Output change"}
        />
        <p className="muted small">
          When output falls, part of the headcount saving came from doing less, not from AI. Finance credits agents only with the output they deliver (see Savings).
        </p>
      </section>

      <section className="card">
        <h3>By team, {monthLabel(LAST_ACTUAL)}</h3>
        <DataTable
          header={["Team", "Headcount", "Agent share of PRs", "Acceptance", "Agent PR cost", "Developer PR cost", "Agents' net output (FTE)"]}
          rows={teams.map((x) => [x.t.name, x.fte.toFixed(0), share(x.r.agentShare === 0 ? 0 : x.r.agentPrs / (x.r.agentPrs + x.r.humanPrs)), share(x.r.acceptanceRate), usd2(x.agentCost), usd2(x.humanCost), x.netFte.toFixed(0)])}
          numeric={[1, 2, 3, 4, 5, 6]}
          csvName="teams.csv"
        />
      </section>

      <section className="card">
        <h3>Digital workforce register, {monthLabel(LAST_ACTUAL)}</h3>
        <DataTable
          header={["Agent", "Use case", "Autonomy", "Human in the loop", "Tasks", "Success", "Token cost"]}
          rows={register.map((a) => [a.name, useCaseName(a.useCase), a.autonomy, a.humanInLoop, int(a.tasks), a.successRate === null ? "–" : share(a.successRate), usd2(a.tokenCost / 100)])}
          numeric={[4, 5, 6]}
          csvName="agent-register.csv"
        />
        <p className="muted small">Success: merged PRs per attempt (coding), conversations resolved without a human (service), documents processed straight through (invoices).</p>
      </section>

      <section className="card">
        <h3>How finance tracks an agent</h3>
        <div className="rules">
          <div><h4>Identity and owner</h4><p>Each agent has its own API key, a use-case tag at the AI gateway and a named owner who answers for its cost, like a cost centre manager.</p></div>
          <div><h4>Output, not activity</h4><p>Count merged pull requests, resolved conversations or processed documents. Attempts that fail still cost tokens and appear in the cost per unit.</p></div>
          <div><h4>The human cost of agents</h4><p>Review and rework time is logged and charged to the agent at the loaded developer rate. It is most of the cost of an agent pull request.</p></div>
        </div>
      </section>
    </div>
  );
}
