# AI cost control for management

A portfolio project: how a finance team gives management control over AI cost. It tracks every AI dollar of an imagined global company, **Example Inc** (about 20,000 employees, USD, IFRS), compares AI agents with the developers whose work they take over, separates real savings from claimed ones, and checks AI investment cases against actuals.

**All data is generated.** Example Inc, its vendors ("Model vendor A" and so on) and every price are invented. Nothing here describes a real company or a real vendor's prices.

## The questions it answers

| Question management asks | Where | What the model shows (FY2026, actuals to November) |
| --- | --- | --- |
| Where is our AI money going? | Spend tracking | $16.0M of AI spend, $0.7M (4.9%) over budget. 96% of it is tagged to a use case, up from 74% in January 2025. 58% is shared platform and the AI platform team. |
| What does a unit of AI work cost? | Unit economics | Price per million tokens fell from $7.61 to $3.62 since June 2025, but token volume grew 20x, so the bill rose. A service conversation costs $1.38 against $3.20 at the outsourced contact centre. |
| If agents take over developer work, how do we track it? | Agents vs developers | Every agent has an identity, an owner, an autonomy level and a cost. An agent-written pull request costs $336 fully loaded against $1,372 for a developer; tokens are only 31% of it, review and rework the rest. |
| Are the savings real? | Savings | Engineering headcount cuts saved $22.3M, but agent output explains only $13.7M; the rest came from delivering less work and is not credited to AI. Net AI benefit is +$0.3M in FY2026 and +$26.5M forecast for FY2027. $5.3M of soft savings is reported and never counted. |
| Do the AI investments pay back? | Investment cases | Coding agents: NPV $66.3M against $69.6M approved; benefits arrived slower and tokens cost 85% more than planned. Customer service agent slightly ahead of its case, document processing behind. |
| What does IFRS change? | Accounting and method | Agents replace capitalised developer time, so the EBITDA saving ($8.7M) is smaller than the cash saving ($12.4M). Termination benefits (IAS 19) and a take-or-pay shortfall (IAS 37) are provided for. |

## How to run it

```bash
npm ci
npm run typecheck     # TypeScript, strict
npm test              # engine tests
npm run build:data    # writes data/*.csv; fails if any control check fails
npm run dev:web       # the web app at http://localhost:5173
npm run build:web     # static build in web/dist (works from any folder of a static host)
```

The web app runs the same engine in the browser, so every number on screen equals the CSV files.

## How the model works

### Spend tracking

- **Six categories:** Model API usage, GPU compute, AI seat licences, AI platform and tools, AI platform team, shadow AI. Each has a driver and a place in the books (vendor invoice, cloud bill, SaaS accounts payable, payroll, expense claims).
- **Seven use cases** owned by business units: coding agents, customer service agent, document processing, sales copilot, knowledge assistant, fraud models, and the shared AI platform.
- **Tagging:** part of each source's cost carries a use-case tag; coverage rises as the tagging policy is enforced at the AI gateway and in procurement. Payroll is always tagged (cost centre mapping); expense claims never are.
- **Shadow AI:** unapproved AI subscriptions found by the monthly accounts payable and card scan, by the claimant's business unit. The approved-tools policy from May 2026 cuts it by about two thirds.
- **Commitment:** a $3.5M take-or-pay contract with Model vendor A (March 2026 to February 2027). Model routing moved traffic to cheaper models, so drawdown falls short by $0.45M.

### Showback

1. Tagged cost goes to its use case.
2. Untagged cost follows the tagged split of the same vendor in the same month.
3. The shared platform (gateway, vector store, evaluation, AI platform team) follows token use. Fraud models use no tokens and carry none of it (a disclosed simplification).
4. Use cases go to their business unit; the knowledge assistant and office copilot seats are split by employees; shadow AI stays with the claimant's unit.

Every split uses largest-remainder allocation in integer cents, so showback equals spend to the cent in every month.

### Usage and unit economics

Tasks follow an adoption curve per use case. Tokens = tasks x tokens per task. Cost = tokens x price per million tokens for the model tier (frontier or small). Prices fall in steps (July 2025, April 2026, and an assumed cut in April 2027). Model routing moves simple requests to small models over six months from March 2026.

### Agents vs developers

- Eight engineering teams, 600 internal developers and 200 contractors in January 2025.
- An agent pull request needs attempts (acceptance rises from 55% to 80%), developer review (2.5 hours falling to 1.5) and rework (14% of merged PRs falling to 6%, 6 hours each).
- Developers' output is the time left after review and rework, at 10 merged pull requests a month.
- **Fully loaded agent cost** = tokens + agent platform + review and rework time at the loaded developer rate.
- **Output in FTE** = all merged pull requests at January 2025 productivity. **Agents' net output** = output in FTE less headcount.
- Headcount moves only by contractor releases (40 FTE October 2025, 60 April 2026, 30 planned April 2027), developer attrition not backfilled (0.6% a month from October 2025) and a voluntary redundancy of 18 manual QA roles (October 2026).

### Savings

Each initiative in the register has a **type** (hard, cost avoidance, soft) and a **status** (identified, validated, banked). The net AI benefit is:

```
  engineering headcount savings (hard)
+ adjustment to what agent output explains   (cuts beyond agent output are not AI savings)
+ other hard savings                          (BPO contacts, document processing)
+ cost avoidance                              (developer hires avoided)
- all AI spend
- one-off costs and amortisation              (training, termination benefits, amortisation of builds)
= net AI benefit
```

Model routing and seat rightsizing are savings in AI spend itself: the lower AI spend already carries them, so they are shown as a memo and not added again. Soft savings (knowledge assistant time saved) are shown and never added. The net benefit is a cost view before IAS 38 capitalisation; the EBITDA effect is shown separately. The engineering benefit credited to agents is the cost of the same output without agents (output in FTE at the January 2025 mix) less actual labour.

### Investment cases

Three approved business cases (coding agents, customer service agent, document processing) against a current view: actuals for 2025 and 2026, forecast for 2027, 2027 held flat for 2028 and 2029. Cash basis (builds count when paid). Run cost comes from showback, so the commitment shortfall sits in 2026 when it is provided for, although the cash goes out in March 2027 (a small timing difference, disclosed). NPV at a 9% cost of capital with year-end discounting, IRR by bisection, payback interpolated within the year. Scenarios change token price and adoption for 2027 onwards only.

### Budget and forecast

Actual months come from the generator with seeded noise. Forecast months (December 2026 to December 2027) come from the same drivers without noise. The budget is the plan model times a factor per category and year, so variances show where plans were wrong: token usage above plan, seats and the platform team below.

### Accounting (IFRS)

| Item | Treatment |
| --- | --- |
| Model API tokens used in operations | Expensed as used |
| Agent tokens and sandboxes used on development-phase projects | Capitalised with the asset (IAS 38.66(a)), 30% by time tracking |
| Developer time on development-phase projects | Capitalised (IAS 38.57, 38.66(b)); research and maintenance expensed |
| AI seat licences | Expensed: general tools, not directly attributable to one asset (IAS 38.67) |
| Configuring SaaS AI the company does not control | Expensed (IFRIC agenda decision, April 2021) |
| Service agent and document processing builds | Capitalised, amortised over 36 months from go-live (IAS 38.97) |
| Agent platform integration and guardrails build | Capitalised: code the company controls (IAS 38.57; unlike SaaS configuration), amortised over 36 months |
| Voluntary redundancy | Provision when the offer can no longer be withdrawn, September 2026 (IAS 19.165(a), 19.166) |
| Take-or-pay shortfall | Onerous contract provision for the unavoidable cost, November 2026 (IAS 37.66-68) |

## Explain this result

The card on the Summary page explains the year in plain English: why spend differs from budget, whether AI pays back, and what next year's forecast rests on.

- **Facts:** `src/engine/explain.ts` turns the engine's figures into facts, each with an id and the exact text of its value.
- **Who writes it:** by default the explanation is prepared from the facts, without AI. With your own API key, Claude writes it (`src/ai/explain.ts`, structured output). The key stays in the browser tab and is sent only to the Claude API.
- **Control:** `checkExplanation` rejects an explanation that cites an unknown fact, or whose text holds a number, or a written sign, that is not in one of its cited facts. So no number on screen comes from the model. The control tests numbers written in digits, not the wording: a wrong "over" or "under" is for the reader to catch, which is why every point lists its sources.

## Control checks

`npm run build:data` stops if any check fails. They are written to `data/fact_controls.csv` and shown in the app.

| Check | What it tests |
| --- | --- |
| C1 | Spend lines equal the generated cost items, plus shadow AI and the shortfall provision |
| C2 | Showback equals spend, every month, to the cent |
| C3 | Nothing is left on the shared platform after allocation |
| C4 | Token cost in the usage table equals Model API cost items |
| C5 | Coding agent tokens by team add up to the use case |
| C6 | Agent register token cost equals usage token cost |
| C7 | Termination benefits provision is charged and fully paid |
| C8 | Commitment drawdown plus shortfall equals the commitment |

## Data files

All money is in USD with two decimals, computed from integer cents. Months are `YYYY-MM`.

| File | Grain | Content |
| --- | --- | --- |
| `dim_period.csv` | month | year, quarter, actual or forecast |
| `dim_business_unit.csv` | business unit | name, employees |
| `dim_use_case.csv` | use case | name, owner, business unit, unit of work |
| `dim_category.csv` | category | name, driver, source in the books |
| `dim_vendor.csv` | vendor | name, category, source (all imagined) |
| `dim_team.csv` | engineering team | January 2025 internal and contractor FTE |
| `dim_initiative.csv` | savings initiative | use case, type, status, owner, evidence, in_ai_spend (memo: the saving is inside lower AI spend) |
| `fact_spend_lines.csv` | spend line | month, Actual/Forecast, source, vendor, category, use case (blank if untagged), business unit (shadow AI only), tagged, shadow, amount |
| `fact_budget.csv` | month x category | budget |
| `fact_showback.csv` | month x use case x business unit x layer | allocated cost; layers: Tagged, Untagged allocated by rule, Shared platform, Shadow AI |
| `fact_usage.csv` | month x use case | tasks (GPU hours for fraud models), tokens in millions by tier, token cost, cost without routing |
| `fact_engineering.csv` | month x team | headcount and its movements, agent share, agent PRs, attempts, acceptance, human PRs, review and rework hours, output in FTE, labour cost, tokens, token cost, agent platform cost |
| `fact_savings.csv` | month x initiative | savings value |
| `fact_transition_costs.csv` | month x item | one-off opex, capex (cash) and amortisation by use case |
| `fact_capitalisation.csv` | month | engineering cost without agents, labour, agent cost, capitalised amounts, cash saving, EBITDA saving |
| `fact_provisions.csv` | month x provision | opening, charge, utilised, closing |
| `fact_commitment.csv` | month | Model vendor A drawdown and cumulative |
| `fact_agent_register.csv` | month x agent | use case, team, autonomy, human in the loop, tasks, success rate, token cost |
| `fact_investment_cases.csv` | case x view x year | benefits, token cost, other run cost, one-off, cash flow |
| `fact_investment_metrics.csv` | case x view | NPV, IRR, payback, five-year cash |
| `fact_net_benefit.csv` | month | net AI benefit components (engineering cuts, attribution adjustment, other hard, avoidance, AI spend, one-off), net, soft and in-AI-spend memo; months add up to the year figures |
| `fact_unit_economics.csv` | month, use case (actual months) | units of work, fully allocated AI cost, coding cost stack (tokens, platform, review and rework), cost of the same units without AI |
| `fact_controls.csv` | check | expected, actual, passed |

## Repository

- `src/engine/`: the calculation engine (generator, spend and showback, benefits and accounting, investment maths, figures for the pages, facts and control for the explanation).
- `src/ai/explain.ts`: the call to Claude for "Explain this result" (live mode).
- `scripts/build-data.ts`: builds the model and writes `data/`.
- `test/`: engine tests, the figures quoted in the write-ups (`headlines.test.ts`), the Power BI drift test (`powerbi.test.ts`) and a tie-out of the Power BI check figures, recomputed from `data/` the way the measures compute them (`powerbi-figures.test.ts`), and the control on "Explain this result" with a stubbed API (`explain.test.ts`).
- `web/`: the web app (React, ECharts), seven pages.
- `docs/case-study.md`: the write-up for the portfolio site.

Power BI: `powerbi/AICostControl.pbip` (9 pages), generated by `npm run build:powerbi` from `powerbi/queries.pq` and `powerbi/measures.dax`; see `powerbi/GUIDE.md`.
