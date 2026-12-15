# Team rules

Second portfolio project for Kacper (owner): AI cost control for management (AI spend tracking, unit economics, AI agents vs developers, savings realisation, AI investment cases, IFRS treatment). Same agent team and escalation rules as `reixkpuk/it-cost-forecast` (see its CLAUDE.md); decisions in project memory `/decision-log.md` and `/ai-cost-control.md`.

## Engineering rules

- `npm run typecheck`, `npm test` and `npm run build:data` must pass before every push. `build:data` fails if any control check fails.
- Money is integer cents; data is seeded and deterministic; every output CSV is documented in the README.
- All company data, vendors and prices are imagined (Example Inc, "Model vendor A"). Never present them as real.
- Soft savings never enter totals or investment cases.
