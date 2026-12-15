// Power Query (M) for the AI cost control model: one query per table, with its column types.
// scripts/build-powerbi.ts reads the "// ---- table ----" blocks below and writes them into the semantic model
// (powerbi/AICostControl.SemanticModel). The generator adds the month table (DimMonth), the selection tables and the
// relationships. Every query reads one CSV, so Power BI never asks for privacy levels. BaseUrl points to data/:
//    https://raw.githubusercontent.com/reixkpuk/ai-cost-control/main/data/

// ---- DimMonth ----
fnLoadCsv("dim_period.csv", {{"month", type text}, {"year", Int64.Type}, {"quarter", type text}, {"is_actual", type logical}})

// ---- dim_business_unit ----
fnLoadCsv("dim_business_unit.csv", {{"business_unit", type text}, {"name", type text}, {"employees", Int64.Type}})

// ---- dim_use_case ----
fnLoadCsv("dim_use_case.csv", {{"use_case", type text}, {"name", type text}, {"owner", type text}, {"business_unit", type text}, {"unit", type text}})

// ---- dim_category ----
fnLoadCsv("dim_category.csv", {{"category", type text}, {"name", type text}, {"driver", type text}, {"source", type text}})

// ---- dim_vendor ----
fnLoadCsv("dim_vendor.csv", {{"vendor", type text}, {"name", type text}, {"category", type text}, {"source", type text}})

// ---- dim_team ----
fnLoadCsv("dim_team.csv", {{"team", type text}, {"name", type text}, {"internal_fte_jan_2025", Int64.Type}, {"contractor_fte_jan_2025", Int64.Type}})

// ---- dim_initiative ----
fnLoadCsv("dim_initiative.csv", {{"initiative", type text}, {"name", type text}, {"use_case", type text}, {"type", type text}, {"status", type text}, {"owner", type text}, {"evidence", type text}, {"in_ai_spend", type logical}})

// ---- fact_spend_lines ----
fnLoadCsv("fact_spend_lines.csv", {{"line_id", type text}, {"month", type text}, {"version", type text}, {"source", type text}, {"vendor", type text}, {"category", type text}, {"use_case", type text}, {"business_unit", type text}, {"tagged", type logical}, {"shadow", type logical}, {"amount_usd", type number}, {"note", type text}})

// ---- fact_budget ----
fnLoadCsv("fact_budget.csv", {{"month", type text}, {"category", type text}, {"amount_usd", type number}})

// ---- fact_showback ----
fnLoadCsv("fact_showback.csv", {{"month", type text}, {"version", type text}, {"use_case", type text}, {"business_unit", type text}, {"layer", type text}, {"amount_usd", type number}})

// ---- fact_usage ----
fnLoadCsv("fact_usage.csv", {{"month", type text}, {"use_case", type text}, {"tasks", Int64.Type}, {"tokens_m", type number}, {"frontier_tokens_m", type number}, {"small_tokens_m", type number}, {"cost_usd", type number}, {"cost_without_routing_usd", type number}})

// ---- fact_unit_economics ----
fnLoadCsv("fact_unit_economics.csv", {{"month", type text}, {"use_case", type text}, {"unit", type text}, {"units", Int64.Type}, {"ai_cost_usd", type number}, {"token_cost_usd", type number}, {"platform_cost_usd", type number}, {"review_rework_cost_usd", type number}, {"alternative_cost_usd", type number}, {"alternative", type text}})

// ---- fact_engineering ----
fnLoadCsv("fact_engineering.csv", {{"month", type text}, {"team", type text}, {"internal_fte", type number}, {"contractor_fte", type number}, {"attrition_fte", type number}, {"redundancy_fte", type number}, {"released_contractor_fte", type number}, {"agent_share", type number}, {"agent_prs", Int64.Type}, {"agent_attempts", Int64.Type}, {"acceptance_rate", type number}, {"human_prs", Int64.Type}, {"review_hours", type number}, {"rework_hours", type number}, {"baseline_fte", type number}, {"labour_cost_usd", type number}, {"tokens_m", type number}, {"token_cost_usd", type number}, {"agent_platform_cost_usd", type number}})

// ---- fact_agent_register ----
fnLoadCsv("fact_agent_register.csv", {{"month", type text}, {"agent", type text}, {"name", type text}, {"use_case", type text}, {"team", type text}, {"autonomy", type text}, {"human_in_loop", type text}, {"tasks", Int64.Type}, {"success_rate", type number}, {"token_cost_usd", type number}})

// ---- fact_savings ----
fnLoadCsv("fact_savings.csv", {{"month", type text}, {"initiative", type text}, {"amount_usd", type number}})

// ---- fact_net_benefit ----
fnLoadCsv("fact_net_benefit.csv", {{"month", type text}, {"engineering_cuts_usd", type number}, {"attribution_adjustment_usd", type number}, {"other_hard_usd", type number}, {"avoidance_usd", type number}, {"ai_spend_usd", type number}, {"one_off_usd", type number}, {"net_benefit_usd", type number}, {"soft_usd", type number}, {"in_ai_spend_usd", type number}})

// ---- fact_transition_costs ----
fnLoadCsv("fact_transition_costs.csv", {{"month", type text}, {"use_case", type text}, {"item", type text}, {"kind", type text}, {"amount_usd", type number}})

// ---- fact_capitalisation ----
fnLoadCsv("fact_capitalisation.csv", {{"month", type text}, {"baseline_cost_usd", type number}, {"labour_cost_usd", type number}, {"agent_cost_usd", type number}, {"capitalised_labour_usd", type number}, {"capitalised_agent_usd", type number}, {"baseline_capitalised_usd", type number}, {"cash_saving_usd", type number}, {"ebitda_saving_usd", type number}})

// ---- fact_provisions ----
fnLoadCsv("fact_provisions.csv", {{"month", type text}, {"provision", type text}, {"opening_usd", type number}, {"charge_usd", type number}, {"utilised_usd", type number}, {"closing_usd", type number}})

// ---- fact_commitment ----
fnLoadCsv("fact_commitment.csv", {{"month", type text}, {"is_actual", type logical}, {"drawn_usd", type number}, {"cumulative_usd", type number}})

// ---- fact_investment_cases ----
fnLoadCsv("fact_investment_cases.csv", {{"case", type text}, {"view", type text}, {"year", Int64.Type}, {"benefits_usd", type number}, {"token_cost_usd", type number}, {"other_run_cost_usd", type number}, {"one_off_usd", type number}, {"cash_flow_usd", type number}})

// ---- fact_investment_metrics ----
fnLoadCsv("fact_investment_metrics.csv", {{"case", type text}, {"view", type text}, {"npv_usd", type number}, {"irr", type number}, {"payback_years", type number}, {"total_cash_flow_usd", type number}})

// ---- fact_controls ----
fnLoadCsv("fact_controls.csv", {{"check", type text}, {"description", type text}, {"expected_usd", type number}, {"actual_usd", type number}, {"passed", type logical}})
