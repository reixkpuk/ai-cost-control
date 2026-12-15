# AI cost control: design

Approved by Kacper on 2026-12-15 (decision card: "Web app first, Power BI later").

## Intent

A second portfolio project, in English, next to the IT cost forecast. It shows a finance professional who gives management control over AI cost at a time when most organisations cannot answer four questions:

1. **Where is our AI money going?** AI cost is spread over cloud invoices, SaaS seats, GPU bills, platform tools, payroll and expense claims, mostly untagged.
2. **What does a unit of AI work cost?** Per million tokens, per agent task, per resolved ticket, per merged pull request.
3. **If AI agents take over developer work, how do we track it and does it save money?** Agents need to be tracked like a workforce, with a fully loaded cost that includes the people who review their work.
4. **Do our AI investments pay back?** Savings that are real (banked in the budget) versus savings that are only claimed, and business cases checked against actuals.

The audience is management: CFO, CIO, engineering leadership and finance business partners.

## Goals

- One reconciled view of AI spend for an imagined company (Example Inc, about 20,000 employees, USD, IFRS), actuals January 2025 to November 2026, forecast to December 2027.
- A cost taxonomy, tagging coverage, shadow AI and committed-spend tracking.
- Unit economics and the "agent versus developer" comparison per engineering team.
- A savings register with a strict path: identified, validated, banked.
- AI investment cases (NPV, IRR, payback) with scenarios and a post-investment review.
- IFRS treatment that changes the numbers: IAS 38 capitalisation of agent cost, IAS 37 and IAS 19 for restructuring, a take-or-pay shortfall accrual.

## Non-goals

- No real company data, vendor prices or vendor names. Vendors are "Model vendor A" etc.
- No Power BI report in the first release (phase 2, reusing the same CSVs).
- No live connection to cloud billing APIs.

## Anti-goals

- Savings that look large but would not survive a CFO's question ("is it in the budget?"). Soft savings must never be added to hard savings.
- Numbers that do not tie: every total in the app must equal the CSVs, and spend must equal showback to the cent.

## Approaches considered

1. **Extend the it-cost-forecast repository** with an AI module. Rejected: Kacper asked for a separate project, and a recruiter should see two distinct case studies.
2. **Separate repository, same stack (TypeScript engine, generated CSVs, Vite + React + ECharts web app running the engine in the browser).** Chosen: proven in the first project, deterministic, testable, free to host on GitHub Pages, and Power BI can read the CSVs later.
3. **Spreadsheet model only.** Rejected: weaker as a portfolio piece and hard to test.

## Model

- **Spend lines** by source (vendor invoice, cloud bill, SaaS AP, payroll, expense claims), vendor, category (Model API, GPU compute, Seats, Platform, People, Shadow AI) and, when tagged, use case. Tagging coverage rises from about 55% to above 90%. Untagged cost is allocated by rule and flagged.
- **Use cases** owned by business units: coding agents, customer service agent, document processing, sales copilot, knowledge assistant, fraud models, plus the shared AI platform (allocated by token share).
- **Usage**: tasks x tokens per task x price per million tokens, by model tier. Prices fall, volume rises faster.
- **Engineering**: 8 teams with internal and contractor developers. Agent pull requests need attempts (acceptance rate), human review hours and rework. Fully loaded agent cost = tokens + agent platform + review + rework. FTE-equivalent = merged agent PRs / human PRs per FTE, less review and rework time.
- **Savings register**: contractor releases, non-backfilled attrition, avoided hires, BPO reduction, model routing, seat rightsizing, knowledge assistant time saved. Each line is hard, cost avoidance or soft, and identified, validated or banked. Engineering lines are computed from the engineering model so they tie.
- **Investment cases**: approved business case versus current view (actuals plus forecast), NPV at 9% WACC, IRR, payback, scenarios for token price and adoption.
- **Accounting**: IAS 38.66(a) lets agent token cost consumed in the development phase of internally generated software be capitalised like developer time; replacing developers with agents therefore lowers capitalisation, so the EBITDA saving is smaller than the cash saving. Restructuring under IAS 37 / IAS 19 is a one-off transition cost. Committed spend with Model vendor A is tracked, and an expected shortfall is accrued.

## Pages

Summary, Spend tracking, Unit economics, Agents vs developers, Savings, Investment cases, Accounting and method.

## Left to the builder

Exact parameter values, chart choices, layout and wording, within the rules above.
