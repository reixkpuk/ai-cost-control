/**
 * Builds the Power BI report as a Power BI Project (PBIP): a TMDL semantic model and a PBIR report, both plain
 * text, that Power BI Desktop opens directly (File > Open > powerbi/AICostControl.pbip).
 *
 * Sources of truth, both reviewed: powerbi/queries.pq (tables, columns and types) and powerbi/measures.dax
 * (every measure). This script adds the month columns, the selection tables (message_line, benefit_step, pr_kind,
 * dim_investment_case), the relationships, the theme and the report pages. Same generator design as the IT cost
 * forecast report (reixkpuk/it-cost-forecast), which was checked in Power BI Desktop.
 *
 *   npm run build:powerbi
 */
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { pathToFileURL } from "node:url";
import { LAST_ACTUAL } from "../src/engine/period";
import { INVESTMENT_CASES } from "../src/engine/investments";
import { CATEGORIES } from "../src/engine/masterdata";

const ROOT = join(import.meta.dirname, "..");
const OUT = join(ROOT, "powerbi");
const NAME = "AICostControl";
const MODEL_DIR = join(OUT, `${NAME}.SemanticModel`);
const REPORT_DIR = join(OUT, `${NAME}.Report`);
const BASE_URL = "https://raw.githubusercontent.com/reixkpuk/ai-cost-control/main/data/";
const SCHEMA = "https://developer.microsoft.com/json-schemas/fabric";
const V = { visual: "2.4.0", page: "2.0.0", report: "3.0.0" };
/** The base theme as Power BI Desktop (Nov 2026) writes it; the custom theme on top only overrides it. */
const BASE_THEME = "Fluent2-CY26SU11";
const THEME_VERSION = { visual: "2.15.0", report: "3.4.0", page: "2.3.1" };

// ---------------------------------------------------------------------------------------------
// Semantic model
// ---------------------------------------------------------------------------------------------

type MType = "type text" | "type number" | "type date" | "type logical" | "Int64.Type";
const DATA_TYPE: Record<MType, string> = {
  "type text": "string", "type number": "double", "type date": "dateTime", "type logical": "boolean", "Int64.Type": "int64",
};

interface ColumnDef { name: string; type: MType; hidden?: boolean; sortBy?: string; /** DAX: a calculated column. */ expression?: string }

interface TableDef {
  name: string;
  /** The CSV in data/ that the table loads (fnLoadCsv). Empty for a table built in Power Query alone. */
  file: string;
  columns: ColumnDef[];
  /** Named Power Query steps after Source; the last one is the result. */
  steps?: [string, string][];
  /** Columns the steps add. */
  extraColumns?: ColumnDef[];
  /** The whole Power Query expression, for a table that is not one CSV (selection tables). */
  m?: string;
}

/** Tables from queries.pq: `// ---- name ----` followed by `fnLoadCsv("file.csv", {{"col", type}, ...})`. */
function readQueries(): TableDef[] {
  const text = readFileSync(join(OUT, "queries.pq"), "utf8");
  const out: TableDef[] = [];
  for (const m of text.matchAll(/\/\/ ---- (\w+)[^\n]*----\r?\nfnLoadCsv\("([^"]+)", \{(.*)\}\)/g)) {
    const columns = [...m[3]!.matchAll(/\{"([^"]+)", (type text|type number|type date|type logical|Int64\.Type)\}/g)]
      .map((c) => ({ name: c[1]!, type: c[2] as MType }));
    out.push({ name: m[1]!, file: m[2]!, columns });
  }
  return out;
}

interface MeasureDef {
  name: string;
  expression: string;
  description: string;
  folder: string;
  /** From a "// format: ..." line above the measure. */
  format?: string;
}

/** Measures from measures.dax: `Name = expression`, the comment lines above it as the description. */
function readMeasures(): MeasureDef[] {
  const lines = readFileSync(join(OUT, "measures.dax"), "utf8").split(/\r?\n/);
  const out: MeasureDef[] = [];
  let folder = "Actuals and budget";
  let comments: string[] = [];
  let format: string | undefined;
  let current: MeasureDef | null = null;
  let skipping = false;
  const isStart = (l: string) => {
    const m = /^([A-Za-z][^=]*?) =(?:\s|$)/.exec(l);
    return m && !m[1]!.includes("[") && !/^(VAR|RETURN|IF|CALCULATE|DIVIDE|SUM|AVERAGEX|TOTALYTD)\b/.test(m[1]!) ? m[1]!.trim() : null;
  };
  const finish = () => {
    if (current) out.push({ ...current, expression: current.expression.trimEnd() });
    current = null;
  };
  for (const line of lines) {
    if (skipping) { if (line.trim() === "") skipping = false; continue; }
    if (line.startsWith("DimDate =")) { skipping = true; continue; }
    const section = /^\/\/ =+ (.+?) =+$/.exec(line);
    if (section) { finish(); folder = section[1]!; comments = []; format = undefined; continue; }
    const directive = /^\/\/ format: (.+)$/.exec(line);
    if (directive) { finish(); format = directive[1]!.trim(); continue; }
    if (line.startsWith("//")) { finish(); comments.push(line.replace(/^\/\/\s?/, "")); continue; }
    if (line.trim() === "") { finish(); comments = []; format = undefined; continue; }
    const name = isStart(line);
    if (name) {
      finish();
      let first = line.slice(line.indexOf(" =") + 2).trim();
      let note = "";
      const c = first.indexOf("//");
      if (c >= 0) { note = first.slice(c + 2).trim(); first = first.slice(0, c).trim(); }
      const sentence = note ? `${note[0]!.toUpperCase()}${note.slice(1)}${/[.!?]$/.test(note) ? "" : "."}` : "";
      const description = [...comments, sentence].filter(Boolean).join(" ");
      current = { name, expression: first ? `${first}\n` : "", description, folder, format };
      comments = [];
      format = undefined;
      continue;
    }
    if (!current) throw new Error(`measures.dax: "${line.trim()}" is outside any measure (a blank line or column-0 comment ended the one above)`);
    current.expression += `${line}\n`;
  }
  finish();
  // A comment or blank line at column 0 ends a measure, so a body cut short must fail here, not in Power BI.
  const body = (e: string) => e.replace(/"[^"]*"/g, '""').replace(/\/\/.*$/gm, "");
  for (const m of out) {
    const e = body(m.expression);
    const depth = [...e].reduce((d, ch) => d + (ch === "(" ? 1 : ch === ")" ? -1 : 0), 0);
    if (depth !== 0 || (/\bVAR\b/.test(e) && !/\bRETURN\b/.test(e))) {
      throw new Error(`Measure "${m.name}" looks cut short: indent comment lines inside a measure and keep it free of blank lines`);
    }
  }
  return out;
}

const quote = (n: string) => (/^[A-Za-z_][A-Za-z0-9_]*$/.test(n) ? n : `'${n.replace(/'/g, "''")}'`);
const indent = (text: string, tabs: number) => text.split("\n").map((l) => (l.trim() ? "\t".repeat(tabs) + l : "")).join("\n");

/** Money in whole dollars (visuals show it in $M through display units); changes carry a sign; ratios in %;
 * text measures have no format. Power BI visuals ignore the ",," scaling of a format string, hence display units. */
const MONEY = "\\$#,0";
const SIGNED_MONEY = "+\\$#,0;-\\$#,0;\\$0";
const TEXT_MEASURE = /(Text|Color|Message|Status|Month)$|^Title /;

function formatOf(m: MeasureDef): string | undefined {
  if (m.format) return m.format;
  const n = m.name;
  if (TEXT_MEASURE.test(n)) return undefined;
  const signed = /\bvs\b|Change|Adjustment|Net AI Benefit|Step|Growth|Saving %/.test(n);
  if (n.endsWith("%")) return signed ? "+0.0%;-0.0%;0.0%" : "0.0%";
  return signed ? SIGNED_MONEY : MONEY;
}

const SUM_COLUMNS = /_usd$/;
const UNSIGNED = new Set<string>();

function tableTmdl(t: TableDef): string {
  const cols = [...t.columns, ...(t.extraColumns ?? [])];
  const out = [`table ${quote(t.name)}`, ""];
  for (const c of cols) {
    const unsigned = UNSIGNED.has(`${t.name}.${c.name}`);
    const numeric = c.type === "type number" && SUM_COLUMNS.test(c.name) && !unsigned;
    out.push(c.expression ? `\tcolumn ${quote(c.name)} = ${c.expression}` : `\tcolumn ${quote(c.name)}`);
    out.push(`\t\tdataType: ${DATA_TYPE[c.type]}`);
    // Keys that point to a dimension are hidden: users slice by the dimension, as in a star schema.
    if (c.hidden || unsigned || RELATIONSHIPS.some(([ft, fc]) => ft === t.name && fc === c.name)) out.push("\t\tisHidden");
    if (c.type === "type number") out.push(`\t\tformatString: ${/share|rate|irr/.test(c.name) ? "0.0%" : "#,0.00"}`);
    if (c.type === "type date") out.push("\t\tformatString: yyyy-mm-dd");
    if (c.type === "Int64.Type") out.push("\t\tformatString: 0");
    out.push(`\t\tsummarizeBy: ${numeric ? "sum" : "none"}`);
    if (!c.expression) out.push(`\t\tsourceColumn: ${c.name}`);
    if (c.sortBy) out.push(`\t\tsortByColumn: ${quote(c.sortBy)}`);
    out.push("");
  }
  let m = t.m;
  if (!m) {
    const types = `{${t.columns.map((c) => `{"${c.name}", ${c.type}}`).join(", ")}}`;
    const steps: [string, string][] = [["Source", `fnLoadCsv("${t.file}", ${types})`], ...(t.steps ?? [])];
    m = ["let", ...steps.map(([n, e], i) => `    ${n} = ${e}${i < steps.length - 1 ? "," : ""}`), "in", `    ${steps.at(-1)![0]}`].join("\n");
  }
  out.push(`\tpartition ${quote(t.name)} = m`, "\t\tmode: import", "\t\tsource =");
  out.push(indent(m, 3), "");
  return out.join("\n");
}

const mText = (s: string) => `"${s.replace(/"/g, '""')}"`;
/** A small table typed in Power Query: [column, type][] and its rows. */
function literalTable(name: string, cols: [string, MType, ColumnDef["sortBy"]?, boolean?][], rows: (string | number)[][]): TableDef {
  const type = `type table [${cols.map(([n, t]) => `${quote(n)} = ${t === "Int64.Type" ? "Int64.Type" : t.replace("type ", "")}`).join(", ")}]`;
  const body = rows.map((r) => `{${r.map((v) => (typeof v === "number" ? String(v) : mText(v))).join(", ")}}`).join(", ");
  return {
    name,
    file: "",
    columns: cols.map(([n, t, sortBy, hidden]) => ({ name: n, type: t, sortBy, hidden })),
    m: `let\n    Source = #table(${type}, {${body}})\nin\n    Source`,
  };
}

/** Tables built in Power Query alone: the rows of the message list, the steps of the benefit bridge, the two kinds of
 * pull request and the investment cases (names from the engine). */
const SELECTION_TABLES: TableDef[] = [
  literalTable("message_line", [["topic", "type text", "sort"], ["sort", "Int64.Type", undefined, true]],
    [["Spend", 1], ["Savings", 2], ["Agents", 3], ["Net benefit", 4], ["Soft savings", 5]]),
  literalTable("benefit_step", [["step", "type text", "sort"], ["sort", "Int64.Type", undefined, true]],
    [["Headcount cuts", 1], ["Not from agents", 2], ["Other hard savings", 3], ["Hires avoided", 4], ["AI spend", 5], ["One-off costs", 6]]),
  literalTable("pr_kind", [["kind", "type text", "sort"], ["sort", "Int64.Type", undefined, true]], [["Agent-written", 1], ["Developer-written", 2]]),
  literalTable("dim_investment_case", [["case", "type text"], ["name", "type text", "sort"], ["sort", "Int64.Type", undefined, true]],
    INVESTMENT_CASES.map((c, i) => [c.id, c.name, i + 1])),
];

function addSteps(tables: TableDef[]) {
  const t = (name: string) => tables.find((x) => x.name === name)!;
  // The month table: a date for each month, "Nov 26" for chart axes (sorted by the month key), "Nov 2026" for slicers.
  t("DimMonth").steps = [
    ["AddStart", 'Table.AddColumn(Source, "Month Start", each #date(Number.From(Text.Start([month], 4)), Number.From(Text.End([month], 2)), 1), type date)'],
    ["AddLabel", 'Table.AddColumn(AddStart, "Month Label", each Date.ToText([Month Start], "MMM yy", "en-US"), type text)'],
    ["AddName", 'Table.AddColumn(AddLabel, "Month Name", each Date.ToText([Month Start], "MMM yyyy", "en-US"), type text)'],
    ["AddKind", 'Table.AddColumn(AddName, "Actual or forecast", each if [is_actual] then "Actual" else "Forecast", type text)'],
    ["AddFy", 'Table.AddColumn(AddKind, "FY", each "FY" & Text.From([year]), type text)'],
  ];
  t("DimMonth").extraColumns = [
    { name: "Month Start", type: "type date" },
    { name: "Month Label", type: "type text", sortBy: "month" },
    { name: "Month Name", type: "type text", sortBy: "month" },
    { name: "Actual or forecast", type: "type text" },
    { name: "FY", type: "type text" },
  ];
  // Years of an investment case as text: a whole-number axis would turn continuous.
  t("fact_investment_cases").steps = [["AddYear", 'Table.AddColumn(Source, "year_label", each Text.From([year]), type text)']];
  t("fact_investment_cases").extraColumns = [{ name: "year_label", type: "type text" }];
  // Categories in the engine's order (model APIs first), not alphabetical.
  t("dim_category").steps = [["AddSort", `Table.AddColumn(Source, "sort", each List.PositionOf({${CATEGORIES.map((c) => mText(c.id)).join(", ")}}, [category]) + 1, Int64.Type)`]];
  t("dim_category").extraColumns = [{ name: "sort", type: "Int64.Type", hidden: true }];
  t("dim_category").columns.find((c) => c.name === "name")!.sortBy = "sort";
  t("dim_initiative").columns.find((c) => c.name === "name")!.sortBy = "initiative";
}

function measuresTmdl(measures: MeasureDef[]): string {
  const out = ["table _Measures", ""];
  for (const m of measures) {
    if (m.description) out.push(...wrap(m.description).map((l) => `\t/// ${l}`));
    const exprLines = m.expression.trim().split("\n");
    if (exprLines.length === 1) out.push(`\tmeasure ${quote(m.name)} = ${exprLines[0]}`);
    else out.push(`\tmeasure ${quote(m.name)} =`, indent(m.expression.trim(), 3));
    const fmt = formatOf(m);
    if (fmt) out.push(`\t\tformatString: ${fmt}`);
    out.push(`\t\tdisplayFolder: ${m.folder}`, "");
  }
  out.push("\tcolumn Measures", "\t\tdataType: string", "\t\tisHidden", "\t\tsummarizeBy: none", "\t\tsourceColumn: Measures", "");
  out.push("\tpartition _Measures = m", "\t\tmode: import", "\t\tsource =", indent(`let\n    Source = #table(type table [Measures = text], {})\nin\n    Source`, 3), "");
  return out.join("\n");
}

function wrap(text: string, width = 110): string[] {
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let cur = "";
  for (const w of words) {
    if ((cur + " " + w).trim().length > width) { lines.push(cur.trim()); cur = w; } else cur += ` ${w}`;
  }
  if (cur.trim()) lines.push(cur.trim());
  return lines;
}

/** Many-to-one relationships, single direction: [from table, from column, to table, to column]. */
const R = (tables: string[], col: string, to: string, toCol = col): [string, string, string, string][] => tables.map((t) => [t, col, to, toCol]);
const RELATIONSHIPS: [string, string, string, string][] = [
  ...R(["fact_spend_lines", "fact_budget", "fact_showback", "fact_usage", "fact_unit_economics", "fact_engineering", "fact_agent_register", "fact_savings",
    "fact_net_benefit", "fact_transition_costs", "fact_capitalisation", "fact_provisions", "fact_commitment"], "month", "DimMonth"),
  ...R(["fact_spend_lines", "fact_budget"], "category", "dim_category"),
  ...R(["fact_spend_lines"], "vendor", "dim_vendor"),
  ...R(["fact_showback", "fact_usage", "fact_unit_economics", "fact_agent_register", "fact_transition_costs", "dim_initiative"], "use_case", "dim_use_case"),
  ...R(["fact_showback"], "business_unit", "dim_business_unit"),
  ...R(["fact_engineering", "fact_agent_register"], "team", "dim_team"),
  ...R(["fact_savings"], "initiative", "dim_initiative"),
  ...R(["fact_investment_cases", "fact_investment_metrics"], "case", "dim_investment_case"),
];

function buildModel(tables: TableDef[], measures: MeasureDef[]) {
  const files: Record<string, string> = {};
  files["definition.pbism"] = json({ $schema: `${SCHEMA}/item/semanticModel/definitionProperties/1.0.0/schema.json`, version: "4.0", settings: {} });
  files[".platform"] = json({
    $schema: `${SCHEMA}/gitIntegration/platformProperties/2.0.0/schema.json`,
    metadata: { type: "SemanticModel", displayName: NAME },
    config: { version: "2.0", logicalId: "0d74b04e-06e1-416b-b199-d84ccabd32c5" },
  });
  files["definition/database.tmdl"] = "database\n\tcompatibilityLevel: 1600\n";
  const names = [...tables.map((t) => t.name), "_Measures"];
  files["definition/model.tmdl"] = [
    "model Model",
    "\tculture: en-US",
    "\tdefaultPowerBIDataSourceVersion: powerBI_V3",
    "\tsourceQueryCulture: en-US",
    "\tdataAccessOptions",
    "\t\tlegacyRedirects",
    "\t\treturnErrorValuesAsNull",
    "",
    "\tannotation __PBI_TimeIntelligenceEnabled = 0",
    "",
    ...names.map((n) => `ref table ${quote(n)}`),
    "",
  ].join("\n");
  files["definition/expressions.tmdl"] = [
    `expression BaseUrl = "${BASE_URL}" meta [IsParameterQuery = true, Type = "Text", IsParameterQueryRequired = true]`,
    "\tannotation PBI_ResultType = Text",
    "",
    "/// Loads one CSV from the repository's data folder and sets the column types (en-US number format).",
    "expression fnLoadCsv =",
    indent(`(fileName as text, types as list) as table =>
let
    Source = Csv.Document(Web.Contents(BaseUrl, [RelativePath = fileName]), [Delimiter = ",", Encoding = 65001, QuoteStyle = QuoteStyle.Csv]),
    Promoted = Table.PromoteHeaders(Source, [PromoteAllScalars = true]),
    Typed = Table.TransformColumnTypes(Promoted, types, "en-US")
in
    Typed`, 2),
    "\tannotation PBI_ResultType = Function",
    "",
  ].join("\n");
  files["definition/relationships.tmdl"] = RELATIONSHIPS.map(([ft, fc, tt, tc]) =>
    `relationship ${ft}_${fc}_${tt}\n\tfromColumn: ${quote(ft)}.${quote(fc)}\n\ttoColumn: ${quote(tt)}.${quote(tc)}\n`).join("\n");
  for (const t of tables) files[`definition/tables/${t.name}.tmdl`] = tableTmdl(t);
  files["definition/tables/_Measures.tmdl"] = measuresTmdl(measures);
  return files;
}

// ---------------------------------------------------------------------------------------------
// Report (PBIR)
// ---------------------------------------------------------------------------------------------

type Field = { kind: "column" | "measure"; table: string; name: string; label?: string };
const col = (table: string, name: string, label?: string): Field => ({ kind: "column", table, name, label });
const mea = (name: string, label?: string): Field => ({ kind: "measure", table: "_Measures", name, label });

const lit = (v: string | number | boolean) =>
  ({ expr: { Literal: { Value: typeof v === "string" ? `'${v.replace(/'/g, "''")}'` : typeof v === "number" ? `${v}D` : String(v) } } });

function fieldExpr(f: Field) {
  const source = { Expression: { SourceRef: { Entity: f.table } }, Property: f.name };
  return f.kind === "measure" ? { Measure: source } : { Column: source };
}

const queryRef = (f: Field) => `${f.table}.${f.name}`;

function projection(f: Field) {
  return {
    field: fieldExpr(f),
    queryRef: queryRef(f),
    nativeQueryRef: f.name,
    ...(f.label ? { displayName: f.label } : {}),
  };
}

type Value = string | number | boolean;
interface FilterSpec { table: string; column: string; values: Value[]; locked?: boolean; exclude?: boolean; measure?: boolean }

/** A literal in a filter: text in quotes, whole numbers as Int64 (the Year columns), booleans as is. */
const filterLiteral = (v: Value) =>
  ({ Literal: { Value: typeof v === "string" ? `'${v.replace(/'/g, "''")}'` : typeof v === "number" ? `${v}L` : String(v) } });

function filterCondition(f: FilterSpec) {
  const inCondition = { In: { Expressions: [{ Column: { Expression: { SourceRef: { Source: "t" } }, Property: f.column } }], Values: f.values.map((v) => [filterLiteral(v)]) } };
  return { Version: 2, From: [{ Name: "t", Entity: f.table, Type: 0 }], Where: [{ Condition: f.exclude ? { Not: { Expression: inCondition } } : inCondition }] };
}

function filterContainer(name: string, f: FilterSpec) {
  // A measure filter keeps the rows where the measure equals the (one) value: a visual-level filter on a flag.
  if (f.measure) {
    const ref = (src: object) => ({ Measure: { Expression: { SourceRef: src }, Property: f.column } });
    return {
      name,
      field: ref({ Entity: f.table }),
      type: "Advanced",
      filter: {
        Version: 2,
        From: [{ Name: "m", Entity: f.table, Type: 0 }],
        Where: [{ Condition: { Comparison: { ComparisonKind: 0, Left: ref({ Source: "m" }), Right: filterLiteral(f.values[0]!) } } }],
      },
      howCreated: "User",
    };
  }
  return {
    name,
    field: { Column: { Expression: { SourceRef: { Entity: f.table } }, Property: f.column } },
    type: "Categorical",
    filter: filterCondition(f),
    howCreated: "User",
    ...(f.locked ? { isLockedInViewMode: true } : {}),
  };
}

interface Box { x: number; y: number; w: number; h: number }

interface VisualSpec {
  type: string;
  box: Box;
  /** Short id, unique on the page; the visual's name is `<page id>_<id>`. */
  id?: string;
  roles?: Record<string, Field[]>;
  /** A fixed title, or a text measure for a title that follows the slicers. */
  title?: string | Field;
  objects?: Record<string, unknown[]>;
  /** Container formatting (title, background, border, padding) on top of the title. */
  container?: Record<string, Record<string, unknown>>;
  filters?: FilterSpec[];
  /** Explicit sort, so Power BI does not fall back to its default (often by value). */
  sort?: { field: Field; direction: "Ascending" | "Descending" }[];
  /** Slicers in the same sync group keep one selection across pages. */
  sync?: string;
  /** Ids of visuals on the page whose selection must not filter this one (slicers, mostly). */
  noFilterFrom?: string[];
  /** Tables: show money to the cent instead of in $M (control totals). */
  exact?: boolean;
  /** Tables: money in $K instead of $M (the detail pages for division finance managers). */
  thousands?: boolean;
  /** Tables: column widths in pixels, by query reference (table.field). */
  widths?: Record<string, number>;
  /** Draw a white card under the visual in the background image (default: charts, tables, matrices, KPI cards). */
  card?: boolean;
  /** KPI cards: colour of the stripe along the card's top edge. */
  stripe?: string;
}

interface PageSpec {
  id: string;
  name: string;
  title: string;
  subtitle: string;
  /** One line under the title: the scope of the page. */
  scope?: string;
  /** A text measure for that line instead of fixed text, when the scope follows a slicer. */
  scopeMeasure?: string;
  filters?: FilterSpec[];
  visuals: VisualSpec[];
}

// Layout (UX spec 2026-12-14): a navy rail on the left (0-184), content from x 200 to 1264 on a 1280 x 720 page.
// Rows: title y14, subtitle y42, context strip y64, KPI cards y96-184, content y196-676, footer y688.
// A generated background image per page draws the rail, the cards and their shadows; visuals sit on top, transparent.
const X0 = 200;
const CW = 1064;
const TOP = 196;
const BOTTOM = 676;
const H = BOTTOM - TOP;

// Colours: blue = actual spend (lighter blue = forecast months), gray dotted = budget, teal = value delivered;
// red and green only for over or under a reference or a benefit that falls or rises, always with a sign.
const INK = "#172033";
const MUTED = "#566176";
const LABEL = "#374151";
const BLUE = "#1D5FD1";
const LIGHT_BLUE = "#5B8DEF";
const ORANGE = "#D2561A";
const GRAY = "#6B7280";
const RED = "#B93A4C";
const GREEN = "#1F7A55";
const NAVY = "#1D3F7A";
const TEAL = "#0B7A70";
const CANVAS = "#ECEFF4";
const RAIL = "#0F1B33";
const STRIPE = { primary: BLUE, compare: ORANGE, budget: GRAY, value: TEAL, neutral: "#CBD3DF" } as const;
type Role = keyof typeof STRIPE;

const color = (hex: string) => ({ solid: { color: lit(hex) } });
const colorBy = (measure: string) => ({ solid: { color: { expr: fieldExpr(mea(measure)) } } });
const everyPoint = { data: [{ dataViewWildcard: { matchingOption: 1 } }] };

/** Series colours (and dashes) of a line, column or combo chart, by measure. */
function seriesStyle(series: [Field, string, ("dashed" | "dotted")?][]) {
  const dashed = series.filter((s) => s[2]);
  return {
    dataPoint: series.map(([f, hex]) => ({ properties: { fill: color(hex) }, selector: { metadata: queryRef(f) } })),
    ...(dashed.length ? { lineStyles: dashed.map(([f, , style]) => ({ properties: { lineStyle: lit(style!), strokeWidth: lit(1.5) }, selector: { metadata: queryRef(f) } })) } : {}),
  };
}

/** Colour of one value of a legend (series) column. */
const seriesValueColor = (f: Field, value: string, hex: string) => ({
  properties: { fill: color(hex) },
  selector: { data: [{ scopeId: { Comparison: { ComparisonKind: 0, Left: fieldExpr(f), Right: { Literal: { Value: `'${value}'` } } } } }] },
});

/** Bars coloured by a colour measure (one colour per bar). */
const barColorBy = (measure: string) => ({ dataPoint: [{ properties: { fill: colorBy(measure) }, selector: everyPoint }] });

/** Table or matrix: font colour of one value column from a colour measure. */
const fontColorBy = (column: Field, measure: string) =>
  ({ properties: { fontColor: colorBy(measure) }, selector: { ...everyPoint, metadata: queryRef(column) } });

/** Show values in $M with one decimal (display units 1,000,000). */
const MILLIONS = { labelDisplayUnits: lit(1000000), labelPrecision: lit(1) };
const THOUSANDS = { labelDisplayUnits: lit(1000), labelPrecision: lit(0) };
const LABEL_STYLE = { show: lit(true), color: color(LABEL), fontSize: lit(8), ...MILLIONS };
const dataLabels = { labels: [{ properties: LABEL_STYLE }] };
/** Amounts shown in $M: money measures, except unit costs and per-employee figures, which show in plain dollars. */
const isMoney = (f: Field) => f.kind === "measure" && f.name.endsWith("USD") && !/per |PR |Conversation|Document Cost/.test(f.name);
/** Data labels on every series but one (a flat budget line needs no label at every point). */
const labelsExcept = (f: Field) => ({ labels: [...dataLabels.labels, { properties: { showSeries: lit(false) }, selector: { metadata: queryRef(f) } }] });
const noLegend = { legend: [{ properties: { show: lit(false) } }] };

/** A labelled bar chart: the labels carry the numbers, so no value axis or gridlines; room for long category names. */
const labelledBars = (margin: number) => ({
  labels: [{ properties: { ...LABEL_STYLE, labelPosition: lit("OutsideEnd") } }],
  valueAxis: [{ properties: { show: lit(false), gridlineShow: lit(false) } }],
  categoryAxis: [{ properties: { maxMarginFactor: lit(margin), innerPadding: lit(35) } }],
  ...noLegend,
});

// Waterfalls of cost: an increase is bad (red), a decrease good (green). No legend: the colours explain themselves.
const costWaterfall = {
  sentimentColors: [{ properties: { increaseFill: color(RED), decreaseFill: color(GREEN), totalFill: color(NAVY) } }],
  labels: [{ properties: { ...LABEL_STYLE, labelPosition: lit("OutsideEnd") } }],
  ...noLegend,
};

const FOOTNOTE = "Example Inc is an imagined company: all data, vendors and prices are generated.  Amounts in USD, $M = millions.  Net AI benefit is a cost view, before IAS 38 capitalisation.";

const NO_PADDING = { padding: { top: lit(0), bottom: lit(0), left: lit(0), right: lit(0) } };
/** Tight padding for one-line text (context strip, footer). */
const TIGHT = { padding: { top: lit(2), bottom: lit(0), left: lit(10), right: lit(10) } };

function textbox(box: Box, paragraphs: { text: string; size: number; bold?: boolean; color: string }[], id?: string, container?: VisualSpec["container"]): VisualSpec {
  return {
    type: "textbox",
    box,
    id,
    container,
    objects: {
      general: [{
        properties: {
          paragraphs: paragraphs.map((p) => ({
            textRuns: [{ value: p.text, textStyle: { fontSize: `${p.size}pt`, color: p.color, ...(p.bold ? { fontWeight: "bold" } : {}) } }],
          })),
        },
      }],
    },
  };
}

interface KpiItem {
  f: Field;
  label: string;
  /** The context line under the value (shown as the field's display name). */
  note: string;
  role?: Role;
  colorBy?: string;
  size?: number;
  filters?: FilterSpec[];
}

/** KPI card: label on top, the value large, a short context line under it; a coloured stripe in the background image. */
function kpi(box: Box, it: KpiItem): VisualSpec {
  return {
    type: "card",
    box,
    roles: { Values: [{ ...it.f, label: it.note }] },
    title: it.label,
    stripe: STRIPE[it.role ?? "neutral"],
    // One line only: a wrapped label pushes the value out of the card.
    container: { title: { fontSize: lit(9), fontColor: color(MUTED), titleWrap: lit(false), alignment: lit("center") }, padding: { top: lit(10), bottom: lit(2), left: lit(10), right: lit(10) } },
    objects: {
      labels: [{ properties: { fontSize: lit(it.size ?? 18), fontFamily: lit("Segoe UI Semibold"), ...(isMoney(it.f) ? MILLIONS : { labelDisplayUnits: lit(1) }), color: it.colorBy ? colorBy(it.colorBy) : color(INK) } }],
      categoryLabels: [{ properties: { show: lit(true), fontSize: lit(8), color: color(MUTED) } }],
    },
    filters: it.filters,
  };
}

/** A row of KPI cards across the content width. */
function kpiRow(items: KpiItem[], y = 96, h = 88): VisualSpec[] {
  const gap = 12;
  const w = (CW - gap * (items.length - 1)) / items.length;
  // About 6.2 px a character at 9 pt and 5.4 px at 8 pt, less 20 px padding: longer text would not fit on one line.
  const max = Math.floor((w - 20) / 6.2);
  const maxNote = Math.floor((w - 20) / 5.4);
  for (const it of items) {
    if (it.label.length > max) throw new Error(`KPI label "${it.label}" is longer than ${max} characters`);
    if (it.note.length > maxNote) throw new Error(`KPI note "${it.note}" is longer than ${maxNote} characters`);
  }
  return items.map((it, i) => kpi({ x: X0 + i * (w + gap), y, w, h }, it));
}

function dropdown(box: Box, f: Field, opts: { id: string; initial?: Value; sync?: string; filters?: FilterSpec[]; descending?: boolean; multi?: boolean }): VisualSpec {
  return {
    type: "slicer",
    id: opts.id,
    box,
    roles: { Values: [f] },
    sync: opts.sync,
    filters: opts.filters,
    sort: opts.descending ? [{ field: f, direction: "Descending" }] : undefined,
    container: {
      background: { show: lit(true), color: color("#FFFFFF"), transparency: lit(0) },
      border: { show: lit(true), color: color("#D9DFE8"), radius: lit(8) },
      padding: { top: lit(4), bottom: lit(2), left: lit(10), right: lit(8) },
    },
    objects: {
      data: [{ properties: { mode: lit("Dropdown") } }],
      // Single choice where the page needs one value (cycle, year, scenario); filters start with everything.
      selection: [{ properties: opts.multi ? { selectAllCheckboxEnabled: lit(true) } : { strictSingleSelect: lit(true) } }],
      header: [{ properties: { show: lit(true), fontColor: color(MUTED), textSize: lit(8), fontFamily: lit("Segoe UI") } }],
      items: [{ properties: { fontColor: color(INK), textSize: lit(9), outline: lit("None") } }],
      ...(opts.initial !== undefined ? { general: [{ properties: { filter: { filter: filterCondition({ table: f.table, column: f.name, values: [opts.initial] }) } } }] } : {}),
    },
  };
}

/** Slicer boxes in the header row, right-aligned: the first one is the leftmost. */
const slicerBox = (i: number, of: number, w = 148): Box => ({ x: 1264 - (of - i) * w - (of - 1 - i) * 8, y: 4, w, h: 56 });

const ACTUAL_YEAR = Number(LAST_ACTUAL.slice(0, 4));
/** "Nov 2026": the last closed month, the default of the Month slicer. */
const LAST_MONTH = new Date(`${LAST_ACTUAL}-01T00:00:00Z`).toLocaleString("en-US", { month: "short", year: "numeric", timeZone: "UTC" });

/** The Year slicer, synced on every page that has it: a year picked on one page holds on all. */
const yearSlicer = (i = 0, of = 1): VisualSpec =>
  dropdown(slicerBox(i, of), col("DimMonth", "year", "Year"), { id: "slicer_year", initial: ACTUAL_YEAR, sync: "year" });
/** The Month slicer of the unit pages: actual months only, newest first, synced. */
const monthSlicer = (i = 0, of = 1): VisualSpec =>
  dropdown(slicerBox(i, of), col("DimMonth", "Month Name", "Month"), { id: "slicer_month", initial: LAST_MONTH, sync: "month", descending: true, filters: [{ table: "DimMonth", column: "is_actual", values: [true] }] });

const STRIP: Box = { x: 208, y: 64, w: 1050, h: 26 };

/** One-line strip under the title from a text measure: what the page's figures cover. */
const scopeStrip = (measure: string): VisualSpec => ({
  type: "multiRowCard",
  id: "scope",
  box: STRIP,
  roles: { Values: [mea(measure, "Scope")] },
  container: { title: { show: lit(false) }, padding: { top: lit(0), bottom: lit(0), left: lit(6), right: lit(0) } },
  objects: {
    // A multi-row card shows a single text field as its card title.
    cardTitle: [{ properties: { fontSize: lit(9), color: color("#1F3A68"), fontFamily: lit("Segoe UI") } }],
    dataLabels: [{ properties: { fontSize: lit(9), color: color("#1F3A68") } }],
    categoryLabels: [{ properties: { show: lit(false) } }],
    card: [{ properties: { barShow: lit(false) } }],
  },
});

// Navigation: nine buttons in four groups; the background image draws the icons and the selected pill.
const NAV_GROUPS: [string, number][] = [["OVERVIEW", 84], ["SPEND", 146], ["VALUE", 276], ["CONTROLS", 440]];
const NAV_Y = [102, 164, 198, 232, 294, 328, 362, 396, 458];
const NAV_LABEL: Record<string, string> = {};

/** The chrome every page shares: brand, navigation, title, scope strip, footer. */
function chrome(p: PageSpec): VisualSpec[] {
  const pageSlicers = p.visuals.filter((v) => v.type === "slicer");
  const left = Math.min(1264, ...pageSlicers.map((v) => v.box.x));
  const titleW = left - X0 - 12;
  // About 5.6 px a character at 9 pt and 10 px at 16 pt bold: a longer line wraps and shows a scrollbar.
  if (p.subtitle.length * 5.6 > titleW) throw new Error(`${p.name}: subtitle is too long for ${titleW} px`);
  if (p.title.length * 10 > titleW) throw new Error(`${p.name}: title is too long for ${titleW} px`);
  const out: VisualSpec[] = [
    textbox({ x: 56, y: 18, w: 124, h: 40 }, [
      { text: "Example Inc", size: 11, bold: true, color: "#FFFFFF" },
      { text: "AI cost control", size: 8, color: "#C5CEDD" },
    ], "brand", NO_PADDING),
    ...NAV_GROUPS.map(([label, y], i) => textbox({ x: 20, y, w: 150, h: 16 }, [{ text: label, size: 7, bold: true, color: "#8C9AB3" }], `nav_group_${i + 1}`, NO_PADDING)),
    // Labels first, buttons on top: a click lands on the button.
    ...PAGES.map((target, i) => {
      const selected = target.id === p.id;
      return textbox({ x: 44, y: NAV_Y[i]! + 7, w: 130, h: 18 }, [
        { text: NAV_LABEL[target.id] ?? target.name, size: 9, bold: selected, color: selected ? "#FFFFFF" : "#C5CEDD" },
      ], `nav_label_${String(i + 1).padStart(2, "0")}`, NO_PADDING);
    }),
    ...PAGES.map((target, i): VisualSpec => ({
      type: "actionButton",
      id: `nav_${String(i + 1).padStart(2, "0")}`,
      box: { x: 8, y: NAV_Y[i]!, w: 168, h: 32 },
      card: false,
      container: {
        visualLink: { show: lit(true), type: lit("PageNavigation"), navigationSection: lit(target.id) },
        general: { altText: lit(`Go to ${target.name}`) },
        padding: { top: lit(0), bottom: lit(0), left: lit(0), right: lit(0) },
      },
      objects: {
        icon: [{ properties: { show: lit(false) } }],
        outline: [{ properties: { show: lit(false) } }],
        fill: [{ properties: { show: lit(false) } }, { properties: { show: lit(true), fillColor: color("#FFFFFF"), transparency: lit(92) }, selector: { id: "hover" } }],
        // The label is a textbox under the button: button text sits too low to line up with the icons.
        text: [{ properties: { show: lit(false) } }],
      },
    })),
    textbox({ x: X0, y: 14, w: titleW, h: 30 }, [{ text: p.title, size: 16, bold: true, color: INK }], "title", NO_PADDING),
    textbox({ x: X0, y: 42, w: titleW, h: 20 }, [{ text: p.subtitle, size: 9, color: MUTED }], "subtitle", NO_PADDING),
  ];
  if (p.scopeMeasure) out.push(scopeStrip(p.scopeMeasure));
  else if (p.scope) out.push(textbox(STRIP, [{ text: p.scope, size: 9, color: MUTED }], "scope", { padding: { top: lit(4), bottom: lit(0), left: lit(6), right: lit(6) } }));
  out.push(textbox({ x: X0, y: 688, w: CW, h: 20 }, [{ text: FOOTNOTE, size: 8, color: MUTED }], "footer", TIGHT));
  return out;
}

/** Visuals that sit on a white card in the background image. */
const onCard = (v: VisualSpec) => v.card ?? !["textbox", "slicer", "actionButton", "multiRowCard", "pageNavigator"].includes(v.type);

// Nav icons, 16 x 16, stroked: one per page in page order.
const ICONS: string[] = [
  // Summary: four tiles
  '<rect x="1.5" y="1.5" width="5.5" height="5.5" rx="1.5"/><rect x="9" y="1.5" width="5.5" height="5.5" rx="1.5"/><rect x="1.5" y="9" width="5.5" height="5.5" rx="1.5"/><rect x="9" y="9" width="5.5" height="5.5" rx="1.5"/>',
  // Spend and budget: bars under a dashed budget line
  '<path d="M3 14.5V9M8 14.5V5M13 14.5V7.5"/><path d="M1 3.5h14" stroke-dasharray="1.5 2"/>',
  // Showback: pie
  '<circle cx="8" cy="8" r="6.5"/><path d="M8 8V1.5M8 8h6.5"/>',
  // Unit economics: price falling
  '<path d="M1.5 3.5l4.5 5 3-2.5 5.5 6"/><path d="M10.5 12h4v-4"/>',
  // Agents vs developers: two people
  '<circle cx="5.5" cy="5" r="2.2"/><circle cx="11.2" cy="5.6" r="1.9"/><path d="M1.5 14c0-2.5 1.8-4 4-4s4 1.5 4 4M10 10.2c.4-.1.8-.2 1.2-.2 2 0 3.3 1.4 3.3 3.8"/>',
  // Savings: check in a circle
  '<circle cx="8" cy="8" r="6.5"/><path d="M5 8.2l2 2 4-4.2"/>',
  // Net benefit: bridge
  '<rect x="1.5" y="3" width="3" height="11.5" rx="0.5"/><rect x="6.5" y="3" width="3" height="5" rx="0.5"/><rect x="11.5" y="6" width="3" height="8.5" rx="0.5"/>',
  // Investment cases: target
  '<circle cx="8" cy="8" r="6.5"/><circle cx="8" cy="8" r="3.5"/><circle cx="8" cy="8" r="0.6"/>',
  // IFRS and controls: ledger
  '<rect x="1.5" y="2" width="13" height="12" rx="1.5"/><path d="M1.5 6h13M1.5 10h13M6 2v12"/>',
];

/** The page's background image as SVG (rendered to PNG by scripts/render-powerbi-backgrounds.ts). */
function backgroundSvg(p: PageSpec, visuals: VisualSpec[]): string {
  const r = (n: number) => Math.round(n * 10) / 10;
  const cards = visuals.filter(onCard).map((v) => {
    const { x, y, w, h } = v.box;
    const card = `<rect x="${r(x)}" y="${y}" width="${r(w)}" height="${h}" rx="10" fill="#FFFFFF" stroke="#DDE2EA" filter="url(#shadow)"/>`;
    return v.stripe ? `${card}<rect x="${r(x + 10)}" y="${y}" width="${r(w - 20)}" height="3" rx="1.5" fill="${v.stripe}"/>` : card;
  });
  const sel = PAGES.findIndex((x) => x.id === p.id);
  const icons = PAGES.map((_, i) => `<g transform="translate(20 ${NAV_Y[i]! + 8})" stroke="${i === sel ? "#FFFFFF" : "#8C9AB3"}">${ICONS[i]}</g>`);
  const strip = p.scopeMeasure
    ? `<rect x="200" y="64" width="1064" height="26" rx="6" fill="#EAF1FD"/><rect x="200" y="64" width="3" height="26" fill="${BLUE}"/>`
    : `<rect x="200" y="64" width="1064" height="26" rx="6" fill="#EEF1F5"/>`;
  return [
    '<svg xmlns="http://www.w3.org/2000/svg" width="1280" height="720" viewBox="0 0 1280 720">',
    '<defs><filter id="shadow" x="-5%" y="-5%" width="110%" height="120%"><feDropShadow dx="0" dy="1" stdDeviation="1" flood-color="#0F1B33" flood-opacity="0.08"/><feDropShadow dx="0" dy="4" stdDeviation="6" flood-color="#0F1B33" flood-opacity="0.08"/></filter></defs>',
    `<rect width="1280" height="720" fill="${CANVAS}"/>`,
    `<rect width="184" height="720" fill="${RAIL}"/>`,
    '<rect x="16" y="68" width="152" height="1" fill="#22304D"/>',
    `<rect x="20" y="20" width="28" height="28" rx="7" fill="${BLUE}"/><g fill="#FFFFFF"><rect x="25" y="32" width="4" height="8" rx="1"/><rect x="32" y="27" width="4" height="13" rx="1"/><rect x="39" y="22" width="4" height="18" rx="1"/></g>`,
    `<rect x="8" y="${NAV_Y[sel]}" width="168" height="32" rx="8" fill="#1E2D4A"/><rect x="8" y="${NAV_Y[sel]! + 6}" width="3" height="20" rx="1.5" fill="${LIGHT_BLUE}"/>`,
    `<g fill="none" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">${icons.join("")}</g>`,
    strip,
    ...cards,
    "</svg>",
    "",
  ].join("\n");
}

// Cost categories and showback layers keep one colour on every page (the web app's validated categorical order).
const CAT = ["#257DE0", "#F47230", "#00B894", "#F2A600", "#EE7FAC", "#008A17"];
const categoryColors = () => CATEGORIES.map((c, i) => seriesValueColor(col("dim_category", "name"), c.name, CAT[i]!));
const LAYERS: [string, string][] = [["Tagged", BLUE], ["Untagged, allocated by rule", LIGHT_BLUE], ["Shared platform", TEAL], ["Shadow AI", ORANGE]];
const layerColors = () => LAYERS.map(([v, hex]) => seriesValueColor(col("fact_showback", "layer"), v, hex));
const TYPES: [string, string][] = [["Hard", BLUE], ["Cost avoidance", TEAL], ["Soft", "#9AA5B8"]];
const typeColors = () => TYPES.map(([v, hex]) => seriesValueColor(col("dim_initiative", "type"), v, hex));

/** Labels in plain dollars (unit costs), not $M. */
const unitLabels = (precision = 0) => ({ labels: [{ properties: { ...LABEL_STYLE, labelDisplayUnits: lit(1), labelPrecision: lit(precision) } }] });
/** Labels as plain numbers (FTE, tokens). */
const countLabels = { labels: [{ properties: { ...LABEL_STYLE, labelDisplayUnits: lit(1), labelPrecision: lit(0) } }] };
// Bridge of a benefit: a rise is good (green), a fall bad (red).
const benefitWaterfall = {
  sentimentColors: [{ properties: { increaseFill: color(GREEN), decreaseFill: color(RED), totalFill: color(NAVY) } }],
  labels: [{ properties: { ...LABEL_STYLE, labelPosition: lit("OutsideEnd") } }],
  categoryAxis: [{ properties: { fontSize: lit(8) } }],
  ...noLegend,
};
const monthAxis = col("DimMonth", "Month Label", "Month");
/** Charts over many months use the month date on a continuous axis: a text axis would scroll. */
const dateAxis = col("DimMonth", "Month Start", "Month");
const NO_TOTALS = { total: [{ properties: { totals: lit(false) } }] };
const HALF = (H - 12) / 2;

const PAGES: PageSpec[] = [
  {
    id: "p01_summary",
    name: "Executive summary",
    title: "AI cost and value: executive summary",
    subtitle: "What AI costs, whether it stays in budget, and how much of the claimed savings finance can bank.",
    scopeMeasure: "Scope Year Text",
    visuals: [
      yearSlicer(),
      ...kpiRow([
        { f: mea("AI Spend USD"), label: "AI spend", note: "actual + forecast", role: "primary" },
        { f: mea("Spend vs Budget USD"), label: "Spend vs budget", note: "+ = over budget", role: "budget", colorBy: "Variance Color" },
        { f: mea("Net AI Benefit USD"), label: "Net AI benefit", note: "after all AI spend", colorBy: "Benefit Color", role: "value" },
        { f: mea("Tagged Share Latest %"), label: "Spend tagged", note: "to a use case, latest", role: "neutral" },
        { f: mea("Agent Net FTE Latest", "FTE, net of review"), label: "Agent net output", note: "FTE, net of review", role: "value" },
        { f: mea("Agent PR Cost Latest USD"), label: "Agent pull request", note: "fully loaded, latest", role: "value" },
      ]),
      {
        // The column header ("Key messages") is the title: a tableEx header cannot be hidden.
        type: "tableEx", id: "messages", box: { x: X0, y: TOP, w: CW, h: 166 },
        roles: { Values: [col("message_line", "topic", "Key messages"), mea("Key Message", " ")] },
        sort: [{ field: col("message_line", "topic"), direction: "Ascending" }],
        widths: { "message_line.topic": 110, "_Measures.Key Message": 900 },
        objects: {
          columnHeaders: [{ properties: { show: lit(false) } }],
          values: [{ properties: { wordWrap: lit(true), fontSize: lit(9) } }, { properties: { fontColor: color(INK), fontFamily: lit("Segoe UI Semibold") }, selector: { metadata: "message_line.topic" } }],
          total: [{ properties: { totals: lit(false) } }],
          grid: [{ properties: { gridHorizontal: lit(false), rowPadding: lit(3) } }],
        },
      },
      {
        type: "lineChart", id: "trend", box: { x: X0, y: 374, w: 560, h: BOTTOM - 374 }, title: "Monthly AI spend: actual, forecast and budget, Jan 2025 to Dec 2027",
        roles: { Category: [dateAxis], Y: [mea("Actual Spend USD", "Actual"), mea("Forecast Line USD", "Forecast"), mea("Budget USD", "Budget")] },
        sort: [{ field: dateAxis, direction: "Ascending" }],
        noFilterFrom: ["slicer_year"],
        objects: {
          ...seriesStyle([[mea("Actual Spend USD"), BLUE], [mea("Forecast Line USD"), LIGHT_BLUE, "dashed"], [mea("Budget USD"), GRAY, "dotted"]]),
          valueAxis: [{ properties: { labelDisplayUnits: lit(1000000), labelPrecision: lit(1) } }],
        },
      },
      {
        type: "waterfallChart", id: "bridge", box: { x: X0 + 572, y: 374, w: CW - 572, h: BOTTOM - 374 }, title: mea("Title Benefit Bridge"),
        roles: { Category: [col("benefit_step", "step", "Step")], Y: [mea("Benefit Step USD", "Effect on the benefit")] },
        sort: [{ field: col("benefit_step", "step"), direction: "Ascending" }],
        objects: benefitWaterfall,
      },
    ],
  },
  {
    id: "p02_spend",
    name: "Spend and budget",
    title: "AI spend against budget",
    subtitle: "Every AI cost line from invoices, the cloud bill, accounts payable and payroll, by category and month.",
    scopeMeasure: "Scope Year Text",
    visuals: [
      yearSlicer(),
      ...kpiRow([
        { f: mea("AI Spend USD"), label: "AI spend", note: "actual + forecast", role: "primary" },
        { f: mea("Budget USD"), label: "Budget", note: "full-year budget", role: "budget" },
        { f: mea("Spend vs Budget USD"), label: "Spend vs budget", note: "+ = over budget", role: "budget", colorBy: "Variance Color" },
        { f: mea("Spend vs Budget %"), label: "Spend vs budget %", note: "of budget", role: "budget", colorBy: "Variance Color" },
        { f: mea("Spend Growth %"), label: "Growth on prior year", note: "AI spend" },
      ]),
      {
        type: "columnChart", id: "by_month", box: { x: X0, y: TOP, w: 620, h: H }, title: "Monthly AI spend by category (forecast after the last closed month)",
        roles: { Category: [monthAxis], Series: [col("dim_category", "name", "Category")], Y: [mea("AI Spend USD", "AI spend")] },
        sort: [{ field: monthAxis, direction: "Ascending" }],
        objects: { dataPoint: categoryColors(), valueAxis: [{ properties: { labelDisplayUnits: lit(1000000), labelPrecision: lit(1) } }] },
      },
      {
        type: "tableEx", id: "by_category", box: { x: X0 + 632, y: TOP, w: CW - 632, h: HALF }, title: mea("Title Category"),
        roles: { Values: [col("dim_category", "name", "Category"), mea("AI Spend USD", "Spend"), mea("Budget USD", "Budget"), mea("Spend vs Budget USD", "vs budget"), mea("Spend vs Budget %", "vs budget %")] },
        sort: [{ field: col("dim_category", "name"), direction: "Ascending" }],
        widths: { "dim_category.name": 140, "_Measures.AI Spend USD": 62, "_Measures.Budget USD": 62, "_Measures.Spend vs Budget USD": 66, "_Measures.Spend vs Budget %": 70 },
        objects: { values: [fontColorBy(mea("Spend vs Budget USD"), "Variance Color"), fontColorBy(mea("Spend vs Budget %"), "Variance Color")] },
      },
      {
        type: "lineChart", id: "tagging", box: { x: X0 + 632, y: TOP + HALF + 12, w: CW - 632, h: HALF }, title: "Share of spend tagged to a use case, by month",
        roles: { Category: [dateAxis], Y: [mea("Tagged Share %", "Tagged")] },
        sort: [{ field: dateAxis, direction: "Ascending" }],
        noFilterFrom: ["slicer_year"],
        filters: [{ table: "DimMonth", column: "is_actual", values: [true] }],
        objects: { ...seriesStyle([[mea("Tagged Share %"), TEAL]]), ...noLegend, valueAxis: [{ properties: { start: lit(0.6), end: lit(1) } }] },
      },
    ],
  },
  {
    id: "p03_showback",
    name: "Showback",
    title: "Who uses AI and what it costs them",
    subtitle: "AI cost charged to the use case and business unit that caused it, untagged and shared costs by rule.",
    scopeMeasure: "Scope Year Text",
    visuals: [
      dropdown(slicerBox(0, 2), col("dim_business_unit", "name", "Business unit"), { id: "slicer_bu", sync: "bu", multi: true }),
      yearSlicer(1, 2),
      ...kpiRow([
        { f: mea("Showback USD"), label: "Charged out", note: "equals AI spend", role: "primary" },
        { f: mea("Allocated by Rule USD"), label: "Untagged, by rule", note: "tagged split of vendor-month" },
        { f: mea("Platform Share %"), label: "Shared platform", note: "of cost, by token share" },
        { f: mea("Shadow AI USD"), label: "Shadow AI", note: "to the claimant's unit", role: "compare" },
        { f: mea("Showback per Employee USD"), label: "Cost per employee", note: "USD a year" },
      ]),
      {
        type: "barChart", id: "by_use_case", box: { x: X0, y: TOP, w: 520, h: H }, title: "AI cost by use case, from tag to full allocation",
        roles: { Category: [col("dim_use_case", "name", "Use case")], Series: [col("fact_showback", "layer", "Layer")], Y: [mea("Showback USD", "Cost")] },
        sort: [{ field: mea("Showback USD"), direction: "Descending" }],
        objects: { dataPoint: layerColors(), valueAxis: [{ properties: { labelDisplayUnits: lit(1000000), labelPrecision: lit(1) } }], categoryAxis: [{ properties: { maxMarginFactor: lit(40) } }] },
      },
      {
        type: "clusteredBarChart", id: "by_bu", box: { x: X0 + 532, y: TOP, w: CW - 532, h: HALF }, title: "AI cost by business unit",
        roles: { Category: [col("dim_business_unit", "name", "Business unit")], Y: [mea("Showback USD", "Cost")] },
        sort: [{ field: mea("Showback USD"), direction: "Descending" }],
        objects: { ...seriesStyle([[mea("Showback USD"), BLUE]]), ...labelledBars(40) },
      },
      {
        type: "pivotTable", id: "matrix", box: { x: X0 + 532, y: TOP + HALF + 12, w: CW - 532, h: HALF }, title: "Use case by business unit, $M",
        roles: { Rows: [col("dim_use_case", "name", "Use case")], Columns: [col("dim_business_unit", "business_unit", "Unit")], Values: [mea("Showback USD", "Cost")] },
        objects: { values: [{ properties: { fontSize: lit(8) } }], columnHeaders: [{ properties: { fontSize: lit(8) } }] },
      },
    ],
  },
  {
    id: "p04_units",
    name: "Unit economics",
    title: "What a unit of AI work costs",
    subtitle: "Cost per conversation, document or pull request against the same work without AI, and the price of tokens.",
    scopeMeasure: "Scope Month Text",
    visuals: [
      monthSlicer(),
      ...kpiRow([
        { f: mea("Price per 1M Tokens USD"), label: "Price per 1M tokens", note: "blended, all models", role: "primary" },
        { f: mea("Tokens Billions"), label: "Tokens used", note: "billions in the month" },
        { f: mea("Service Conversation Cost USD"), label: "Service conversation", note: "AI cost per conversation", role: "value" },
        { f: mea("Document Cost USD"), label: "Document processed", note: "AI cost per document", role: "value" },
        { f: mea("Routing Saving USD"), label: "Model routing saving", note: "in the month, memo" },
      ]),
      {
        type: "tableEx", id: "units", box: { x: X0, y: TOP, w: CW, h: 214 }, title: mea("Title Unit Costs"),
        roles: { Values: [col("dim_use_case", "name", "Use case"), col("fact_unit_economics", "unit", "Unit of work"), mea("Units", "Units"), mea("Cost per Unit USD", "AI cost per unit"), mea("Alternative per Unit USD", "Without AI"), mea("Saving per Unit USD", "Saving per unit"), col("fact_unit_economics", "alternative", "Alternative")] },
        sort: [{ field: mea("Unit AI Cost USD"), direction: "Descending" }],
        exact: true,
        widths: { "dim_use_case.name": 190, "fact_unit_economics.unit": 150, "_Measures.Units": 100, "_Measures.Cost per Unit USD": 120, "_Measures.Alternative per Unit USD": 110, "_Measures.Saving per Unit USD": 110, "fact_unit_economics.alternative": 230 },
        objects: { ...NO_TOTALS, grid: [{ properties: { rowPadding: lit(3) } }] },
      },
      {
        type: "lineChart", id: "price", box: { x: X0, y: TOP + 226, w: 344, h: H - 226 }, title: "Price per million tokens, USD",
        roles: { Category: [dateAxis], Y: [mea("Price per 1M Tokens USD", "Price")] },
        sort: [{ field: dateAxis, direction: "Ascending" }],
        noFilterFrom: ["slicer_month"],
        filters: [{ table: "DimMonth", column: "is_actual", values: [true] }, { table: "DimMonth", column: "month", values: ["2025-01", "2025-02", "2025-03", "2025-04", "2025-05"], exclude: true }],
        objects: { ...seriesStyle([[mea("Price per 1M Tokens USD"), BLUE]]), ...noLegend },
      },
      {
        type: "columnChart", id: "tokens", box: { x: X0 + 356, y: TOP + 226, w: 344, h: H - 226 }, title: "Tokens used, billions a month",
        roles: { Category: [dateAxis], Y: [mea("Tokens Billions", "Tokens")] },
        sort: [{ field: dateAxis, direction: "Ascending" }],
        noFilterFrom: ["slicer_month"],
        filters: [{ table: "DimMonth", column: "is_actual", values: [true] }],
        objects: { ...seriesStyle([[mea("Tokens Billions"), LIGHT_BLUE]]), ...noLegend },
      },
      {
        type: "lineChart", id: "routing", box: { x: X0 + 712, y: TOP + 226, w: CW - 712, h: H - 226 }, title: "Token cost with model routing and without it",
        roles: { Category: [dateAxis], Y: [mea("Token Cost Without Routing USD", "Frontier models only"), mea("Token Cost USD", "With routing")] },
        sort: [{ field: dateAxis, direction: "Ascending" }],
        noFilterFrom: ["slicer_month"],
        filters: [{ table: "DimMonth", column: "is_actual", values: [true] }],
        objects: { ...seriesStyle([[mea("Token Cost Without Routing USD"), GRAY, "dashed"], [mea("Token Cost USD"), BLUE]]), valueAxis: [{ properties: { labelDisplayUnits: lit(1000), labelPrecision: lit(0) } }] },
      },
    ],
  },
  {
    id: "p05_agents",
    name: "Agents vs developers",
    title: "AI agents against the developers they work with",
    subtitle: "What an agent-written pull request costs fully loaded, what agents deliver in FTE, and who runs them.",
    scopeMeasure: "Scope Month Text",
    visuals: [
      monthSlicer(),
      ...kpiRow([
        { f: mea("Agent PR Cost USD"), label: "Agent pull request", note: "tokens, platform, review", role: "value" },
        { f: mea("Developer PR Cost USD"), label: "Developer pull request", note: "loaded developer cost", role: "budget" },
        { f: mea("Agent Share %"), label: "Agent share of PRs", note: "of merged pull requests" },
        { f: mea("Agent Net FTE", "FTE, net of review"), label: "Agent net output", note: "FTE, net of review", role: "value" },
        { f: mea("Engineering FTE"), label: "Engineering headcount", note: "internal + contractors", role: "primary" },
        { f: mea("Agents Live"), label: "Agents live", note: "in the agent register" },
      ]),
      {
        type: "barChart", id: "pr_stack", box: { x: X0, y: TOP, w: 520, h: 170 }, title: mea("Title PR Stack"),
        roles: { Category: [col("pr_kind", "kind", "Pull request")], Y: [mea("PR Tokens USD", "Tokens"), mea("PR Platform USD", "Agent platform"), mea("PR Review and Rework USD", "Developer review and rework"), mea("PR Developer Time USD", "Developer time")] },
        sort: [{ field: col("pr_kind", "kind"), direction: "Ascending" }],
        objects: {
          ...seriesStyle([[mea("PR Tokens USD"), CAT[0]!], [mea("PR Platform USD"), CAT[2]!], [mea("PR Review and Rework USD"), CAT[1]!], [mea("PR Developer Time USD"), GRAY]]),
          ...unitLabels(0),
          valueAxis: [{ properties: { show: lit(false), gridlineShow: lit(false) } }],
          categoryAxis: [{ properties: { maxMarginFactor: lit(30) } }],
        },
      },
      {
        type: "lineChart", id: "headcount", box: { x: X0, y: TOP + 182, w: 520, h: H - 182 }, title: "Headcount against the output it delivers, FTE",
        roles: { Category: [dateAxis], Y: [mea("Output in FTE", "Output in FTE"), mea("Engineering FTE", "Headcount")] },
        sort: [{ field: dateAxis, direction: "Ascending" }],
        noFilterFrom: ["slicer_month"],
        objects: { ...seriesStyle([[mea("Output in FTE"), TEAL], [mea("Engineering FTE"), BLUE]]), valueAxis: [{ properties: { start: lit(400) } }] },
      },
      {
        type: "tableEx", id: "teams", box: { x: X0 + 532, y: TOP, w: CW - 532, h: 266 }, title: mea("Title Teams"),
        roles: { Values: [col("dim_team", "name", "Team"), mea("Engineering FTE", "FTE"), mea("Agent PRs", "Agent PRs"), mea("Developer PRs", "Developer PRs"), mea("Agent Share %", "Agent share"), mea("Agent Net FTE", "Agent net FTE")] },
        sort: [{ field: mea("Agent Net FTE"), direction: "Descending" }],
        widths: { "dim_team.name": 130, "_Measures.Engineering FTE": 60, "_Measures.Agent PRs": 66, "_Measures.Developer PRs": 76, "_Measures.Agent Share %": 70, "_Measures.Agent Net FTE": 76 },
        objects: { grid: [{ properties: { rowPadding: lit(1) } }], columnHeaders: [{ properties: { wordWrap: lit(false) } }] },
      },
      {
        type: "tableEx", id: "register", box: { x: X0 + 532, y: TOP + 278, w: CW - 532, h: H - 278 }, title: mea("Title Agents"),
        roles: { Values: [col("fact_agent_register", "name", "Agent"), col("fact_agent_register", "autonomy", "Autonomy"), mea("Agent Tasks", "Tasks"), mea("Agent Success Rate", "Success"), mea("Agent Token Cost USD", "Tokens")] },
        sort: [{ field: mea("Agent Token Cost USD"), direction: "Descending" }],
        thousands: true,
        widths: { "fact_agent_register.name": 170, "fact_agent_register.autonomy": 120, "_Measures.Agent Tasks": 64, "_Measures.Agent Success Rate": 56, "_Measures.Agent Token Cost USD": 56 },
        objects: { ...NO_TOTALS, grid: [{ properties: { rowPadding: lit(1) } }], values: [{ properties: { wordWrap: lit(false) } }] },
      },
    ],
  },
  {
    id: "p06_savings",
    name: "Savings",
    title: "Savings claimed, validated and banked",
    subtitle: "Every initiative with its type, status, owner and evidence. Soft savings are shown and never counted.",
    scopeMeasure: "Scope Year Text",
    visuals: [
      yearSlicer(),
      ...kpiRow([
        { f: mea("Hard Savings USD"), label: "Hard savings", note: "a budget line went down", role: "value" },
        { f: mea("Cost Avoidance USD"), label: "Cost avoidance", note: "cost that did not arise", role: "value" },
        { f: mea("Banked Savings USD"), label: "Banked", note: "in budget or forecast", role: "primary" },
        { f: mea("Soft Savings USD"), label: "Soft savings", note: "reported, never counted", role: "neutral" },
        { f: mea("Savings in AI Spend USD"), label: "Inside lower AI spend", note: "memo, not added again", role: "neutral" },
      ]),
      {
        type: "tableEx", id: "initiatives", box: { x: X0, y: TOP, w: 680, h: H }, title: "Savings initiatives",
        roles: { Values: [col("dim_initiative", "name", "Initiative"), col("dim_initiative", "type", "Type"), col("dim_initiative", "status", "Status"), col("dim_initiative", "owner", "Owner"), mea("Savings USD", "Saving"), mea("In Net Benefit Text", "In net benefit")] },
        sort: [{ field: col("dim_initiative", "name"), direction: "Ascending" }],
        widths: { "dim_initiative.name": 210, "dim_initiative.type": 76, "dim_initiative.status": 62, "dim_initiative.owner": 110, "_Measures.Savings USD": 54, "_Measures.In Net Benefit Text": 110 },
        objects: { ...NO_TOTALS, values: [{ properties: { wordWrap: lit(true) } }], grid: [{ properties: { rowPadding: lit(4) } }] },
      },
      {
        type: "barChart", id: "by_status", box: { x: X0 + 692, y: TOP, w: CW - 692, h: HALF }, title: "By status and type",
        roles: { Category: [col("dim_initiative", "status", "Status")], Series: [col("dim_initiative", "type", "Type")], Y: [mea("Savings USD", "Saving")] },
        sort: [{ field: col("dim_initiative", "status"), direction: "Ascending" }],
        objects: { dataPoint: typeColors(), valueAxis: [{ properties: { labelDisplayUnits: lit(1000000), labelPrecision: lit(1) } }] },
      },
      {
        type: "columnChart", id: "by_month", box: { x: X0 + 692, y: TOP + HALF + 12, w: CW - 692, h: HALF }, title: "By month and type",
        roles: { Category: [monthAxis], Series: [col("dim_initiative", "type", "Type")], Y: [mea("Savings USD", "Saving")] },
        sort: [{ field: monthAxis, direction: "Ascending" }],
        objects: { dataPoint: typeColors(), valueAxis: [{ properties: { labelDisplayUnits: lit(1000000), labelPrecision: lit(1) } }] },
      },
    ],
  },
  {
    id: "p07_benefit",
    name: "Net AI benefit",
    title: "Net AI benefit: what is left after paying for AI",
    subtitle: "Engineering savings restated to what agent output explains, plus other hard savings, less all AI cost.",
    scopeMeasure: "Scope Year Text",
    visuals: [
      yearSlicer(),
      ...kpiRow([
        { f: mea("Net AI Benefit USD"), label: "Net AI benefit", note: "cost view, before IAS 38", colorBy: "Benefit Color", role: "value" },
        { f: mea("Engineering Cuts USD"), label: "Engineering headcount cuts", note: "hard savings claimed" },
        { f: mea("Agent Attributable USD"), label: "Explained by agents", note: "same output, less labour", role: "value" },
        { f: mea("Benefit AI Spend USD"), label: "AI spend", note: "all categories", role: "primary" },
        { f: mea("Net AI Benefit Cumulative USD"), label: "Cumulative net benefit", note: "since Jan 2025", role: "neutral" },
      ]),
      {
        type: "waterfallChart", id: "bridge", box: { x: X0, y: TOP, w: 620, h: H }, title: mea("Title Benefit Bridge"),
        roles: { Category: [col("benefit_step", "step", "Step")], Y: [mea("Benefit Step USD", "Effect on the benefit")] },
        sort: [{ field: col("benefit_step", "step"), direction: "Ascending" }],
        objects: benefitWaterfall,
      },
      {
        type: "columnChart", id: "monthly", box: { x: X0 + 632, y: TOP, w: CW - 632, h: HALF }, title: "Net AI benefit by month",
        roles: { Category: [monthAxis], Y: [mea("Net AI Benefit USD", "Net benefit")] },
        sort: [{ field: monthAxis, direction: "Ascending" }],
        objects: { ...barColorBy("Benefit Color"), ...noLegend, valueAxis: [{ properties: { labelDisplayUnits: lit(1000000), labelPrecision: lit(1) } }] },
      },
      {
        type: "lineChart", id: "cumulative", box: { x: X0 + 632, y: TOP + HALF + 12, w: CW - 632, h: HALF }, title: "Cumulative net AI benefit since Jan 2025",
        roles: { Category: [dateAxis], Y: [mea("Net AI Benefit Cumulative USD", "Cumulative")] },
        sort: [{ field: dateAxis, direction: "Ascending" }],
        noFilterFrom: ["slicer_year"],
        objects: { ...seriesStyle([[mea("Net AI Benefit Cumulative USD"), NAVY]]), ...noLegend, valueAxis: [{ properties: { labelDisplayUnits: lit(1000000), labelPrecision: lit(0) } }] },
      },
    ],
  },
  {
    id: "p08_investments",
    name: "Investment cases",
    title: "Do the AI investments pay back?",
    subtitle: "The approved business case against the current view (actuals plus forecast), NPV at 9%.",
    scope: "Cash flows by year of each case's life (2025 to 2029). The Investment case slicer picks the case for the cards and the chart; the table shows all three.",
    visuals: [
      dropdown(slicerBox(0, 1, 200), col("dim_investment_case", "name", "Investment case"), { id: "slicer_case", initial: INVESTMENT_CASES[0]!.name, sync: "case" }),
      ...kpiRow([
        { f: mea("NPV Current View USD"), label: "NPV, current view", note: "actuals + forecast", role: "primary" },
        { f: mea("NPV Business Case USD"), label: "NPV, approved case", note: "at approval", role: "budget" },
        { f: mea("NPV Change USD"), label: "NPV change", note: "current less approved", colorBy: "NPV Color" },
        { f: mea("IRR Current View"), label: "IRR, current view", note: "approved case shown in table" },
        { f: mea("Payback Current View"), label: "Payback, current view", note: "years from start" },
      ]),
      {
        type: "clusteredColumnChart", id: "cash_flow", box: { x: X0, y: TOP, w: 520, h: H }, title: "Cash flow by year: approved case against current view",
        roles: { Category: [col("fact_investment_cases", "year_label", "Year")], Series: [col("fact_investment_cases", "view", "View")], Y: [mea("Case Cash Flow USD", "Cash flow")] },
        sort: [{ field: col("fact_investment_cases", "year_label"), direction: "Ascending" }],
        objects: {
          dataPoint: [seriesValueColor(col("fact_investment_cases", "view"), "Business case", GRAY), seriesValueColor(col("fact_investment_cases", "view"), "Current view", BLUE)],
          ...dataLabels,
          valueAxis: [{ properties: { labelDisplayUnits: lit(1000000), labelPrecision: lit(0) } }],
        },
      },
      {
        type: "tableEx", id: "cases", box: { x: X0 + 532, y: TOP, w: CW - 532, h: H }, title: "All cases: approved against current view",
        roles: { Values: [col("dim_investment_case", "name", "Case"), mea("NPV Business Case USD", "NPV case"), mea("NPV Current View USD", "NPV now"), mea("NPV Change USD", "Change"), mea("IRR Business Case", "IRR case"), mea("IRR Current View", "IRR now"), mea("Payback Current View", "Payback")] },
        sort: [{ field: col("dim_investment_case", "name"), direction: "Ascending" }],
        noFilterFrom: ["slicer_case"],
        widths: { "dim_investment_case.name": 128, "_Measures.NPV Business Case USD": 62, "_Measures.NPV Current View USD": 56, "_Measures.NPV Change USD": 56, "_Measures.IRR Business Case": 60, "_Measures.IRR Current View": 52, "_Measures.Payback Current View": 60 },
        objects: { values: [fontColorBy(mea("NPV Change USD"), "NPV Color"), { properties: { wordWrap: lit(true) } }], grid: [{ properties: { rowPadding: lit(8) } }], total: [{ properties: { totals: lit(false) } }] },
      },
    ],
  },
  {
    id: "p09_ifrs",
    name: "IFRS and controls",
    title: "Accounting treatment and control checks",
    subtitle: "Capitalisation (IAS 38), termination benefits (IAS 19), the take-or-pay shortfall (IAS 37) and the checks behind the data.",
    scopeMeasure: "Scope Year Text",
    visuals: [
      yearSlicer(),
      ...kpiRow([
        { f: mea("Cash Saving USD"), label: "Engineering cash saving", note: "same output, less cost", role: "value" },
        { f: mea("EBITDA Saving USD"), label: "Engineering EBITDA saving", note: "after IAS 38 capitalisation", role: "value" },
        { f: mea("Termination Provision USD"), label: "Termination benefits", note: "IAS 19, Sep 2026", role: "neutral" },
        { f: mea("Commitment Shortfall USD"), label: "Commitment shortfall", note: "IAS 37, Nov 2026", role: "compare" },
        { f: mea("Controls Text"), label: "Control checks", note: "build stops if one fails", size: 14 },
      ]),
      {
        type: "clusteredColumnChart", id: "cash_ebitda", box: { x: X0, y: TOP, w: 520, h: HALF }, title: "Engineering saving: cash against EBITDA, by year",
        roles: { Category: [col("DimMonth", "FY", "Year")], Y: [mea("Cash Saving USD", "Cash"), mea("EBITDA Saving USD", "EBITDA")] },
        sort: [{ field: col("DimMonth", "FY"), direction: "Ascending" }],
        noFilterFrom: ["slicer_year"],
        objects: { ...seriesStyle([[mea("Cash Saving USD"), BLUE], [mea("EBITDA Saving USD"), TEAL]]), ...dataLabels, valueAxis: [{ properties: { labelDisplayUnits: lit(1000000), labelPrecision: lit(0) } }] },
      },
      {
        type: "lineChart", id: "commitment", box: { x: X0, y: TOP + HALF + 12, w: 520, h: HALF }, title: "Model vendor A commitment: cumulative drawdown",
        roles: { Category: [monthAxis], Y: [mea("Commitment USD", "Commitment"), mea("Commitment Drawn Actual USD", "Drawn, actual"), mea("Commitment Drawn Forecast USD", "Drawn, forecast")] },
        sort: [{ field: monthAxis, direction: "Ascending" }],
        noFilterFrom: ["slicer_year"],
        objects: { ...seriesStyle([[mea("Commitment USD"), GRAY, "dotted"], [mea("Commitment Drawn Actual USD"), BLUE], [mea("Commitment Drawn Forecast USD"), LIGHT_BLUE, "dashed"]]), valueAxis: [{ properties: { labelDisplayUnits: lit(1000000), labelPrecision: lit(1) } }] },
      },
      {
        type: "tableEx", id: "provisions", box: { x: X0 + 532, y: TOP, w: CW - 532, h: HALF }, title: "Provisions roll-forward, $K",
        roles: { Values: [col("fact_provisions", "provision", "Provision"), col("DimMonth", "Month Name", "Month"), mea("Provision Opening USD", "Opening"), mea("Provision Charge USD", "Charge"), mea("Provision Utilised USD", "Paid"), mea("Provision Closing USD", "Closing")] },
        sort: [{ field: col("DimMonth", "Month Name"), direction: "Ascending" }],
        noFilterFrom: ["slicer_year"],
        thousands: true,
        widths: { "fact_provisions.provision": 160, "DimMonth.Month Name": 66, "_Measures.Provision Opening USD": 64, "_Measures.Provision Charge USD": 60, "_Measures.Provision Utilised USD": 52, "_Measures.Provision Closing USD": 60 },
        objects: { total: [{ properties: { totals: lit(false) } }] },
      },
      {
        type: "tableEx", id: "controls", box: { x: X0 + 532, y: TOP + HALF + 12, w: CW - 532, h: HALF }, title: "Control checks (all periods, to the cent)",
        roles: { Values: [col("fact_controls", "check", "Check"), col("fact_controls", "description", "What it tests"), mea("Control Expected USD", "Expected"), mea("Control Actual USD", "Actual"), mea("Control Status", "Status")] },
        sort: [{ field: col("fact_controls", "check"), direction: "Ascending" }],
        noFilterFrom: ["slicer_year"],
        exact: true,
        widths: { "fact_controls.check": 44, "fact_controls.description": 196, "_Measures.Control Expected USD": 96, "_Measures.Control Actual USD": 96, "_Measures.Control Status": 50 },
        objects: { values: [fontColorBy(mea("Control Status"), "Control Color"), { properties: { fontSize: lit(8) } }], total: [{ properties: { totals: lit(false) } }] },
      },
    ],
  },
];

function visualName(pageId: string, v: VisualSpec, i: number) {
  return `${pageId}_${v.id ?? `v${String(i + 1).padStart(2, "0")}`}`;
}

function visualJson(name: string, z: number, v: VisualSpec) {
  // Power BI refuses a query with two fields of the same native name (dim_portfolio.name and dim_account.name):
  // number the second one.
  const seen = new Map<string, number>();
  const unique = (p: ReturnType<typeof projection>) => {
    const n = (seen.get(p.nativeQueryRef) ?? 0) + 1;
    seen.set(p.nativeQueryRef, n);
    return n === 1 ? p : { ...p, nativeQueryRef: `${p.nativeQueryRef}${n}` };
  };
  const queryState = v.roles
    ? Object.fromEntries(Object.entries(v.roles).map(([role, fields]) => [role, { projections: fields.map(projection).map(unique) }]))
    : undefined;
  const sortDefinition = v.sort
    ? { sort: v.sort.map((s) => ({ field: fieldExpr(s.field), direction: s.direction })), isDefaultSort: false }
    : undefined;
  const titleProps: Record<string, unknown> | undefined = v.title
    ? { show: lit(true), text: typeof v.title === "string" ? lit(v.title) : { expr: fieldExpr(v.title) }, ...(v.container?.title ?? {}) }
    : v.type === "slicer" || v.type === "pageNavigator" ? v.container?.title : { show: lit(false), ...(v.container?.title ?? {}) };
  // Alt text for screen readers: the visual's title (a card's label), static or from its title measure.
  const altText = v.title ? { general: { altText: typeof v.title === "string" ? lit(v.title) : { expr: fieldExpr(v.title) } } } : {};
  const container = Object.fromEntries(
    Object.entries({ ...(v.container ?? {}), ...altText, ...(titleProps ? { title: titleProps } : {}) }).map(([k, props]) => [k, [{ properties: props }]]),
  );
  // Tables and matrices: money columns in $M, one decimal, like the cards and charts.
  let objects = v.objects;
  if ((v.type === "tableEx" || v.type === "pivotTable") && !v.exact) {
    const money = Object.values(v.roles ?? {}).flat().filter(isMoney);
    const units = v.thousands ? THOUSANDS : MILLIONS;
    if (money.length) objects = { ...objects, columnFormatting: money.map((f) => ({ properties: units, selector: { metadata: queryRef(f) } })) };
  }
  if (v.widths) {
    objects = {
      ...objects,
      // Power BI shows a horizontal scrollbar unless the columns leave about 48 px (padding, vertical scrollbar):
      // scale the widths down to fit.
      columnWidth: Object.entries(v.widths).map(([ref, px]) => {
        const sum = Object.values(v.widths!).reduce((x, y) => x + y, 0);
        return { properties: { value: lit(Math.floor(px * Math.min(1, (v.box.w - 48) / sum))) }, selector: { metadata: ref } };
      }),
      // Without this Power BI sizes the columns to their content and ignores the widths (horizontal scrollbar).
      columnHeaders: [...((objects?.columnHeaders as unknown[]) ?? []), { properties: { autoSizeColumnWidth: lit(false) } }],
    };
  }
  return {
    $schema: `${SCHEMA}/item/report/definition/visualContainer/${V.visual}/schema.json`,
    name,
    position: { x: v.box.x, y: v.box.y, z, width: v.box.w, height: v.box.h, tabOrder: z },
    visual: {
      visualType: v.type,
      ...(queryState ? { query: { queryState, ...(sortDefinition ? { sortDefinition } : {}) } } : {}),
      ...(objects ? { objects } : {}),
      ...(Object.keys(container).length ? { visualContainerObjects: container } : {}),
      ...(v.sync ? { syncGroup: { groupName: v.sync, fieldChanges: true, filterChanges: true } } : {}),
      drillFilterOtherVisuals: true,
    },
    ...(v.filters ? { filterConfig: { filters: v.filters.map((f, k) => filterContainer(`${name}_f${k + 1}`, f)) } } : {}),
  };
}

/** Custom theme on top of the base theme: brand colours, a quiet type scale, visuals without boxes (the background
 * image draws the cards), light gridlines and one table style. */
const THEME = {
  name: "Example Inc",
  dataColors: [BLUE, ORANGE, TEAL, GRAY, LIGHT_BLUE, NAVY, "#B7791F", "#7C5CC4"],
  background: "#FFFFFF",
  foreground: INK,
  tableAccent: BLUE,
  good: GREEN,
  neutral: GRAY,
  bad: RED,
  maximum: NAVY,
  center: "#EEF1F5",
  minimum: RED,
  textClasses: {
    callout: { fontFace: "Segoe UI Semibold", fontSize: 20, color: INK },
    title: { fontFace: "Segoe UI Semibold", fontSize: 10, color: INK },
    header: { fontFace: "Segoe UI Semibold", fontSize: 9, color: MUTED },
    label: { fontFace: "Segoe UI", fontSize: 9, color: INK },
  },
  visualStyles: {
    "*": {
      "*": {
        title: [{ show: true, fontSize: 10, fontFamily: "Segoe UI Semibold", fontColor: { solid: { color: INK } }, alignment: "left", titleWrap: false }],
        subTitle: [{ show: false }],
        visualHeader: [{ show: false }],
        background: [{ show: false }],
        border: [{ show: false }],
        dropShadow: [{ show: false }],
        padding: [{ left: 14, top: 10, right: 14, bottom: 8 }],
        spacing: [{ customizeSpacing: true, spaceBelowTitle: 6, spaceAbovePlotArea: 6, spaceBelowSubTitle: 4, verticalSpacing: 2 }],
        categoryAxis: [{ fontSize: 8, labelColor: { solid: { color: MUTED } }, showAxisTitle: false, gridlineShow: false }],
        valueAxis: [{ fontSize: 8, labelColor: { solid: { color: MUTED } }, showAxisTitle: false, gridlineShow: true, gridlineColor: { solid: { color: "#E6EAF0" } }, gridlineThickness: 1, gridlineStyle: "solid" }],
        labels: [{ fontSize: 8, color: { solid: { color: LABEL } } }],
        legend: [{ show: true, position: "Top", fontSize: 8, labelColor: { solid: { color: MUTED } } }],
      },
    },
    lineChart: { "*": { lineStyles: [{ lineChartType: "linear", strokeWidth: 2 }] } },
    lineStackedColumnComboChart: { "*": { lineStyles: [{ lineChartType: "linear", strokeWidth: 2 }] } },
    tableEx: {
      "*": {
        actionButtonSection: [{ show: false }],
        columnHeaders: [{ fontSize: 9, fontFamily: "Segoe UI Semibold", fontColor: { solid: { color: MUTED } }, backColor: { solid: { color: "#F1F4F8" } }, wordWrap: true }],
        values: [{ fontSize: 9, fontColorPrimary: { solid: { color: INK } }, fontColorSecondary: { solid: { color: INK } }, backColorPrimary: { solid: { color: "#FFFFFF" } }, backColorSecondary: { solid: { color: "#FFFFFF" } } }],
        grid: [{ gridHorizontal: true, gridHorizontalColor: { solid: { color: "#EEF1F5" } }, gridHorizontalWeight: 1, gridVertical: false, rowPadding: 4, outlineColor: { solid: { color: "#D0D7E2" } } }],
        total: [{ fontFamily: "Segoe UI Semibold", fontColor: { solid: { color: INK } }, backColor: { solid: { color: "#F7F9FC" } } }],
      },
    },
    pivotTable: {
      "*": {
        actionButtonSection: [{ show: false }],
        columnHeaders: [{ fontSize: 9, fontFamily: "Segoe UI Semibold", fontColor: { solid: { color: MUTED } }, backColor: { solid: { color: "#F1F4F8" } }, wordWrap: true }],
        rowHeaders: [{ fontSize: 9, fontColor: { solid: { color: INK } } }],
        values: [{ fontSize: 9, fontColorPrimary: { solid: { color: INK } }, fontColorSecondary: { solid: { color: INK } }, backColorPrimary: { solid: { color: "#FFFFFF" } }, backColorSecondary: { solid: { color: "#FFFFFF" } } }],
        grid: [{ gridHorizontal: true, gridHorizontalColor: { solid: { color: "#EEF1F5" } }, gridHorizontalWeight: 1, gridVertical: false, rowPadding: 4, outlineColor: { solid: { color: "#D0D7E2" } } }],
        subTotals: [{ fontFamily: "Segoe UI Semibold" }],
        total: [{ fontFamily: "Segoe UI Semibold", fontColor: { solid: { color: INK } }, backColor: { solid: { color: "#F7F9FC" } } }],
      },
    },
    page: { "*": { background: [{ color: { solid: { color: CANVAS } }, transparency: 0 }], outspace: [{ color: { solid: { color: CANVAS } } }] } },
  },
};

/** Background images: the SVG sources are generated here; scripts/render-powerbi-backgrounds.ts renders them to PNG. */
export const BG_DIR = join(OUT, "backgrounds");
const bgName = (pageId: string) => `bg_${pageId}.png`;

/** The background as an image visual under everything else: unlike a page background image, it shares the visuals'
 * coordinates, so cards and icons line up with the text on screen and in the PDF export. */
function backgroundVisual(p: PageSpec): VisualSpec {
  return {
    type: "image",
    id: "background",
    box: { x: 0, y: 0, w: 1280, h: 720 },
    card: false,
    container: { padding: { top: lit(0), bottom: lit(0), left: lit(0), right: lit(0) }, general: { altText: lit("Page background") } },
    objects: {
      general: [{ properties: { imageUrl: { expr: { ResourcePackageItem: { PackageName: "RegisteredResources", PackageType: 1, ItemName: bgName(p.id) } } } } }],
      imageScaling: [{ properties: { imageScalingType: lit("Fit") } }],
    },
  };
}

export function backgrounds(): Record<string, string> {
  return Object.fromEntries(PAGES.map((p) => [p.id, backgroundSvg(p, [...chrome(p), ...p.visuals])]));
}

function buildReport() {
  const files: Record<string, string | Buffer> = {};
  files["definition.pbir"] = json({
    $schema: `${SCHEMA}/item/report/definitionProperties/2.0.0/schema.json`,
    version: "4.0",
    datasetReference: { byPath: { path: `../${NAME}.SemanticModel` } },
  });
  files[".platform"] = json({
    $schema: `${SCHEMA}/gitIntegration/platformProperties/2.0.0/schema.json`,
    metadata: { type: "Report", displayName: NAME },
    config: { version: "2.0", logicalId: "d275de0c-b532-42de-bbc8-60fd309c5dcd" },
  });
  files[`StaticResources/SharedResources/BaseThemes/${BASE_THEME}.json`] = readFileSync(join(OUT, "base-theme", `${BASE_THEME}.json`), "utf8");
  files["StaticResources/RegisteredResources/ExampleIncTheme.json"] = json(THEME);
  files["definition/version.json"] = json({ $schema: `${SCHEMA}/item/report/definition/versionMetadata/1.0.0/schema.json`, version: "2.0.0" });
  files["definition/report.json"] = json({
    $schema: `${SCHEMA}/item/report/definition/report/${V.report}/schema.json`,
    themeCollection: {
      baseTheme: { name: BASE_THEME, reportVersionAtImport: THEME_VERSION, type: "SharedResources" },
      customTheme: { name: "ExampleIncTheme.json", reportVersionAtImport: THEME_VERSION, type: "RegisteredResources" },
    },
    resourcePackages: [
      { name: "SharedResources", type: "SharedResources", items: [{ name: BASE_THEME, path: `BaseThemes/${BASE_THEME}.json`, type: "BaseTheme" }] },
      {
        name: "RegisteredResources",
        type: "RegisteredResources",
        items: [
          { name: "ExampleIncTheme.json", path: "ExampleIncTheme.json", type: "CustomTheme" },
          ...PAGES.map((p) => ({ name: bgName(p.id), path: bgName(p.id), type: "Image" })),
        ],
      },
    ],
  });
  files["definition/pages/pages.json"] = json({
    $schema: `${SCHEMA}/item/report/definition/pagesMetadata/1.0.0/schema.json`,
    pageOrder: PAGES.map((p) => p.id),
    activePageName: PAGES[0]!.id,
  });
  for (const p of PAGES) {
    const visuals = [backgroundVisual(p), ...chrome(p), ...p.visuals];
    const names = visuals.map((v, i) => visualName(p.id, v, i));
    const byId = new Map(visuals.map((v, i) => [v.id, names[i]!]));
    const interactions = visuals.flatMap((v, i) => (v.noFilterFrom ?? []).map((src) => ({ source: byId.get(src)!, target: names[i]!, type: "NoFilter" })));
    files[`definition/pages/${p.id}/page.json`] = json({
      $schema: `${SCHEMA}/item/report/definition/page/${V.page}/schema.json`,
      name: p.id,
      displayName: p.name,
      displayOption: "FitToPage",
      height: 720,
      width: 1280,
      objects: {
        background: [{ properties: { color: color(CANVAS), transparency: lit(0) } }],
        outspace: [{ properties: { color: color(CANVAS) } }],
      },
      ...(p.filters ? { filterConfig: { filters: p.filters.map((f, k) => filterContainer(`${p.id}_f${k + 1}`, f)) } } : {}),
      ...(interactions.length ? { visualInteractions: interactions } : {}),
    });
    visuals.forEach((v, i) => {
      files[`definition/pages/${p.id}/visuals/${names[i]}/visual.json`] = json(visualJson(names[i]!, i * 1000, v));
    });
    const png = join(BG_DIR, `${p.id}.png`);
    if (!existsSync(png)) throw new Error(`powerbi/backgrounds/${p.id}.png is missing: run npm run render:powerbi-backgrounds`);
    files[`StaticResources/RegisteredResources/${bgName(p.id)}`] = readFileSync(png);
  }
  return files;
}

// ---------------------------------------------------------------------------------------------
// Checks and output
// ---------------------------------------------------------------------------------------------

function json(x: unknown): string {
  return `${JSON.stringify(x, null, 2)}\n`;
}

/** Every column in queries.pq must exist in its CSV, and every field a visual uses must exist in the model. */
function check(tables: TableDef[], measures: MeasureDef[]) {
  const errors: string[] = [];
  for (const t of tables.filter((x) => x.file)) {
    const header = readFileSync(join(ROOT, "data", t.file), "utf8").split(/\r?\n/, 1)[0]!.split(",");
    for (const c of t.columns) if (!header.includes(c.name)) errors.push(`${t.name}: column ${c.name} is not in data/${t.file}`);
  }
  const columns = new Map<string, Set<string>>(tables.map((t) => [t.name, new Set([...t.columns, ...(t.extraColumns ?? [])].map((c) => c.name))]));
  for (const t of tables) for (const c of [...t.columns, ...(t.extraColumns ?? [])]) if (c.sortBy && !columns.get(t.name)!.has(c.sortBy)) errors.push(`${t.name}[${c.name}] sorts by unknown column ${c.sortBy}`);
  const measureNames = new Set(measures.map((m) => m.name));
  const seen = new Set<string>();
  for (const m of measures) {
    if (seen.has(m.name)) errors.push(`measure ${m.name} is defined twice`);
    seen.add(m.name);
    for (const ref of m.expression.matchAll(/(?<![\w'])\[([^\]@][^\]]*)\]/g)) if (!measureNames.has(ref[1]!)) errors.push(`measure ${m.name} uses unknown measure [${ref[1]}]`);
    for (const ref of m.expression.matchAll(/\b(\w+)\[([^\]]+)\]/g)) if (!columns.get(ref[1]!)?.has(ref[2]!)) errors.push(`measure ${m.name} uses unknown column ${ref[1]}[${ref[2]}]`);
  }
  for (const [ft, fc, tt, tc] of RELATIONSHIPS) {
    if (!columns.get(ft)?.has(fc)) errors.push(`relationship from unknown column ${ft}[${fc}]`);
    if (!columns.get(tt)?.has(tc)) errors.push(`relationship to unknown column ${tt}[${tc}]`);
  }
  const checkField = (where: string, f: Field) => {
    if (f.kind === "measure" && !measureNames.has(f.name)) errors.push(`${where}: unknown measure ${f.name}`);
    if (f.kind === "column" && !columns.get(f.table)?.has(f.name)) errors.push(`${where}: unknown column ${f.table}[${f.name}]`);
  };
  const refs = (x: unknown): string[] => (x && typeof x === "object"
    ? Object.entries(x).flatMap(([k, v]) => (k === "Measure" ? [(v as { Property: string }).Property] : refs(v)))
    : []);
  for (const p of PAGES) {
    const visuals = [...chrome(p), ...p.visuals];
    const ids = visuals.map((v) => v.id).filter(Boolean);
    if (new Set(ids).size !== ids.length) errors.push(`${p.name}: visual ids repeat`);
    for (const v of visuals) {
      for (const f of [...Object.values(v.roles ?? {}).flat(), ...(v.sort ?? []).map((x) => x.field)]) checkField(p.name, f);
      if (v.title && typeof v.title !== "string") checkField(p.name, v.title);
      for (const m of refs(v.objects)) if (!measureNames.has(m)) errors.push(`${p.name}: formatting uses unknown measure ${m}`);
      for (const f of [...(v.filters ?? []), ...(p.filters ?? [])]) {
        if (f.measure ? !measureNames.has(f.column) : !columns.get(f.table)?.has(f.column)) errors.push(`${p.name}: filter on unknown ${f.measure ? "measure" : "column"} ${f.table}[${f.column}]`);
      }
      for (const src of v.noFilterFrom ?? []) if (!ids.includes(src)) errors.push(`${p.name}: interaction from unknown visual ${src}`);
      // Columns wider than the visual (less its padding and scrollbar) add a horizontal scrollbar.
      if (v.widths) {
        const sum = Object.values(v.widths).reduce((a, b) => a + b, 0);
        if (sum > v.box.w - 28) errors.push(`${p.name}: columns of ${v.id} are ${sum} px wide, more than ${v.box.w - 28}`);
      }
      for (const box of [v.box]) if (box.x < 0 || box.y < 0 || box.x + box.w > 1280 || box.y + box.h > 720) errors.push(`${p.name}: visual ${v.id ?? v.type} is off the page`);
    }
  }
  if (errors.length) throw new Error(`Power BI build failed:\n- ${errors.join("\n- ")}`);
}

function write(dir: string, files: Record<string, string | Buffer>) {
  // Replace the generated files but keep Power BI Desktop's local .pbi folder (cache and editor settings).
  if (existsSync(dir)) for (const n of readdirSync(dir)) if (n !== ".pbi") rmSync(join(dir, n), { recursive: true, force: true });
  for (const [rel, text] of Object.entries(files)) {
    const path = join(dir, rel);
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, text);
  }
}

export function buildPowerBi(options: { write?: boolean } = {}) {
  const loaded = readQueries();
  addSteps(loaded);
  const tables = [...loaded, ...SELECTION_TABLES];
  const measures = readMeasures();
  check(tables, measures);
  const model = buildModel(tables, measures);
  const svgs = backgrounds();
  if (options.write !== false) {
    mkdirSync(BG_DIR, { recursive: true });
    for (const [id, svg] of Object.entries(svgs)) writeFileSync(join(BG_DIR, `${id}.svg`), svg);
  }
  const report = buildReport();
  if (options.write !== false) {
    write(MODEL_DIR, model);
    write(REPORT_DIR, report);
    writeFileSync(join(OUT, `${NAME}.pbip`), json({
      $schema: `${SCHEMA}/pbip/pbipProperties/1.0.0/schema.json`,
      version: "1.0",
      artifacts: [{ report: { path: `${NAME}.Report` } }],
      settings: { enableAutoRecovery: true },
    }));
  }
  return { tables, measures, model, report, svgs, pages: PAGES };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const r = buildPowerBi();
  const visuals = Object.keys(r.report).filter((k) => k.endsWith("visual.json")).length;
  console.log(`Power BI project written to powerbi/${NAME}.pbip: ${r.tables.length + 1} tables, ${RELATIONSHIPS.length} relationships, ${r.measures.length} measures, ${r.pages.length} pages, ${visuals} visuals.`);
}
