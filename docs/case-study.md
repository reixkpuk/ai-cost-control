# Case study: putting AI cost under management control

> **Imagined company, real methods.** Example Inc, its vendors and every number below are generated data. The rules, controls and accounting follow how finance works in an IFRS group.

**In one line:** I built a model that finds every AI dollar a company spends, charges it to the use case and business unit that caused it, compares AI agents with the developers whose work they take over, and tells the CFO which AI savings are real and whether the AI investments pay back.

| | |
| --- | --- |
| **Company (imagined)** | Example Inc: about 20,000 employees, reporting in USD under IFRS |
| **Scope** | AI spend of $16.0M in FY2026: model APIs, GPU, seats, platform tools, the AI platform team and shadow AI; 7 use cases, 6 business units, 8 engineering teams |
| **Audience** | CFO, CIO, VP Engineering, finance business partners |
| **Delivered** | Calculation engine (TypeScript) with 8 control checks, web app with 7 pages, 23 documented CSV tables and a 9-page Power BI report |
| **Code** | [github.com/reixkpuk/ai-cost-control](https://github.com/reixkpuk/ai-cost-control) |

## Key figures

| | FY2026 (actuals to November) |
| --- | --- |
| AI spend | **$16.0M**, $0.7M (4.9%) over budget; FY2027 forecast $19.1M |
| Tagged to a use case | **96%** in November 2026, from 74% in January 2025 |
| Agent-written pull request, fully loaded | **$336** against $1,372 for a developer; tokens are 31% of it |
| Engineering headcount savings | $22.3M, of which **$13.7M** explained by agent output |
| Net AI benefit | **+$0.3M**; FY2027 forecast +$26.5M |
| Soft savings claimed | $5.3M, reported and never counted |
| Commitment shortfall | $0.45M on a $3.5M take-or-pay contract, provided for under IAS 37 |

## 1. The problem

Most companies cannot say what they spend on AI. The cost arrives through five doors: usage invoices from model vendors, GPU instances on the cloud bill, seat licences in accounts payable, the salaries of an AI platform team, and subscriptions that employees put on their own cards. Little of it is tagged to the product or team that caused it.

Then come harder questions. If coding agents now write a fifth of the pull requests, is that a saving? Developers still review every one of them. If engineering headcount fell by 167 people, how much of that did the agents make possible, and how much is simply less work being done? And the business case that justified the investment: is anyone checking it against what happened?

## 2. The approach

### One taxonomy, every cent to a use case

Six categories, each with a driver and a place in the books. Spend lines carry a use-case tag where one exists. Untagged cost follows the tagged split of the same vendor and month, the shared platform follows token use, and shared tools follow headcount. Shadow AI is found by a monthly accounts payable and card scan and stays with the claimant's business unit. Every split works in integer cents, so showback equals spend to the cent in every month.

### Unit economics, not just totals

The price paid per million tokens halved, from $7.61 to $3.62, while volume grew twenty times. A falling unit price is not a falling bill. So each use case is measured per unit of work, fully allocated, against what the same unit costs without AI: $1.38 per service conversation against $3.20 at the outsourced contact centre, $0.41 per document against $2.80 by hand.

### Track agents like a workforce

Every agent has an identity (its own API key and gateway tag), an owner, an autonomy level and a monthly cost. Output is counted in merged pull requests, not prompts. The developer time spent reviewing and fixing agent work is logged and charged to the agent at the loaded rate. That changes the answer: of the $336 an agent pull request costs, tokens are $103; the developer who checks it is most of the rest.

### Credit agents only with the output they deliver

Headcount fell from 800 to 633 FTE through contractor releases, attrition that was not backfilled, and a voluntary redundancy. Over the same period, output (merged pull requests at January 2025 productivity) fell by 34 FTE. So part of the headcount saving came from doing less work. The model restates engineering savings to the cost of the same output without agents, less actual labour: $13.7M of the $22.3M.

### A savings register with rules

Every claimed saving is typed (hard, cost avoidance, soft) and staged (identified, validated, banked). Hard savings count once the budget or forecast is reduced. Savings in AI spend itself, such as model routing, are already inside the lower AI bill and are not added a second time. Soft savings, such as the knowledge assistant's $5.3M of "time saved", are reported to show adoption and never added: no budget line changed.

### Business cases checked against actuals

Each AI investment is compared with its approved case on a cash basis: NPV at 9%, IRR, payback, and a post-investment review. The coding agents case still has a strong NPV ($66.3M against $69.6M approved), but benefits arrived slower and tokens cost 85% more than planned, because agents loop, retry and read whole code bases. Token price and adoption scenarios apply to the years still open.

### IFRS that changes the numbers

- Developer time on development-phase projects is capitalised under IAS 38, and so are agent tokens consumed on them (IAS 38.66(a)). Replacing developers with agents lowers capitalised cost, so the FY2026 EBITDA saving ($8.7M) is smaller than the cash saving ($12.4M).
- Seat licences are expensed (not directly attributable to one asset); SaaS configuration follows the April 2021 IFRIC agenda decision.
- The voluntary redundancy is provided for when the offer can no longer be withdrawn (IAS 19.165(a) and 19.166).
- Model routing saved money but moved traffic away from the committed vendor; the unavoidable shortfall is an onerous contract provision (IAS 37.66).

## 3. Controls

Eight checks run on every build and stop it if one fails: spend lines equal source cost, showback equals spend every month, nothing is left on the shared platform, token cost ties between usage and invoices, teams add up to the use case, the agent register ties to usage, provisions roll forward to zero, and drawdown plus shortfall equals the commitment. The data is seeded and deterministic, and the web app runs the same engine as the CSV build, so the screen and the files always agree.

## 4. What management gets

- **Summary:** spend against budget, net AI benefit, tagging coverage, and agents' net output, with five messages that link to the detail. "Explain this result" puts the year into plain English, prepared from the engine or written by Claude with the reader's own key; every number in it must be one the engine supplied, or the explanation is rejected.
- **Spend tracking:** monthly spend by category, tagging coverage, the commitment burn-down, showback by use case and business unit, budget variance and the taxonomy.
- **Unit economics:** price per token against volume, and cost per unit of work against the alternative.
- **Agents vs developers:** cost of a pull request built up from tokens, platform, review and rework; headcount against output; a reconciliation of who left and what agents replaced; the digital workforce register.
- **Savings:** the bridge from claimed savings to net benefit, the register, and the rules.
- **Investment cases:** approved case against current view, with scenarios and a post-investment review.
- **Accounting and method:** the capitalisation effect, policies, provisions and the control checks.

## 5. What this shows

That AI cost is a finance problem before it is a technology problem: it needs a taxonomy, tagging, an owner per agent, and someone willing to say that a saving is not a saving until the budget moves. The tool is built so a CFO can ask "where does this come from?" and get an answer that ties to the cent.
