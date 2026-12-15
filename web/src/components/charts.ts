/**
 * Chart options. Form and marks follow the dataviz rules: one y-axis, 2px lines, bars at most 24px thick with
 * 4px rounded data ends and a 2px surface gap between stacked segments, hairline solid grid, text in text colors,
 * a hover tooltip on every mark, categorical colors in fixed order by entity.
 */
import type { ChartOption } from "./EChart";
import type { ChartTheme } from "../theme";
import { monthLabel } from "../format";

const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';
export type Fmt = (v: number) => string;

function base(t: ChartTheme) {
  return {
    backgroundColor: "transparent",
    textStyle: { fontFamily: FONT, color: t.text },
    animationDuration: 300,
    aria: { enabled: false },
    tooltip: {
      backgroundColor: t.surface,
      borderColor: t.axis,
      borderWidth: 1,
      textStyle: { color: t.text, fontFamily: FONT, fontSize: 12 },
      extraCssText: "box-shadow: 0 2px 8px rgba(0,0,0,0.12); border-radius: 6px;",
    },
  };
}
const axisLabel = (t: ChartTheme) => ({ color: t.textSecondary, fontSize: 11, fontFamily: FONT });
const legend = (t: ChartTheme, icon = "roundRect") => ({ top: 0, left: 0, icon, itemWidth: 12, itemHeight: icon === "roundRect" ? 3 : 10, textStyle: { color: t.textSecondary, fontSize: 12 } });
const valueAxis = (t: ChartTheme, fmt: Fmt, scale = false) => ({
  type: "value", scale, splitNumber: 4,
  splitLine: { lineStyle: { color: t.grid, width: 1, type: "solid" } },
  axisLabel: { ...axisLabel(t), formatter: fmt },
});

export interface LineSeries {
  name: string;
  color: string;
  values: (number | null)[];
  dashed?: boolean;
}

/** Monthly lines on one axis, with a dashed marker at the last actual month. */
export function lineOption(t: ChartTheme, months: readonly string[], series: LineSeries[], fmt: Fmt, lastActual?: string, opts: { min?: number } = {}): ChartOption {
  const showLegend = series.length > 1;
  return {
    ...base(t),
    grid: { left: 8, right: 24, top: showLegend ? 40 : 16, bottom: 8, containLabel: true },
    legend: showLegend ? legend(t) : undefined,
    tooltip: { ...base(t).tooltip, trigger: "axis", axisPointer: { type: "line", lineStyle: { color: t.axis, width: 1 } }, valueFormatter: (v: number | null) => (v === null || v === undefined ? "–" : fmt(v)) },
    xAxis: { type: "category", data: months.map(monthLabel), boundaryGap: false, axisLine: { lineStyle: { color: t.axis } }, axisTick: { show: false }, axisLabel: { ...axisLabel(t), hideOverlap: true } },
    yAxis: { ...valueAxis(t, fmt, opts.min === undefined), min: opts.min },
    series: series.map((s, i) => ({
      name: s.name, type: "line", data: s.values, showSymbol: false, symbolSize: 8, connectNulls: false,
      lineStyle: { width: 2, color: s.color, type: s.dashed ? [6, 4] : "solid", cap: "round", join: "round" },
      itemStyle: { color: s.color, borderColor: t.surface, borderWidth: 2 },
      emphasis: { focus: "none" }, z: 3 + i,
      markLine: i === 0 && lastActual
        ? { silent: true, symbol: "none", lineStyle: { color: t.textSecondary, width: 1.5, type: [6, 4] }, label: { color: t.textSecondary, fontSize: 11, formatter: `Last actual ${monthLabel(lastActual)}`, position: "insideEndTop" }, data: [{ xAxis: monthLabel(lastActual) }] }
        : undefined,
    })),
  };
}

export interface BarSeries {
  name: string;
  color: string;
  values: number[];
}

/**
 * Vertical bars by category (months or years). Stacked: segments with a 2px surface gap and the top segment rounded.
 * Grouped: bars side by side. A dashed marker can split actual and forecast months.
 */
export function barOption(t: ChartTheme, labels: string[], series: BarSeries[], fmt: Fmt, opts: { stacked?: boolean; markAt?: string; markLabel?: string; narrow?: boolean } = {}): ChartOption {
  const showLegend = series.length > 1;
  const n = labels.length;
  return {
    ...base(t),
    // Six legend items wrap to three rows on a phone: leave room for them.
    grid: { left: 8, right: 16, top: showLegend ? (opts.narrow && series.length > 3 ? 84 : 40) : 16, bottom: 8, containLabel: true },
    legend: showLegend ? legend(t, "roundRect") : undefined,
    tooltip: { ...base(t).tooltip, trigger: "axis", axisPointer: { type: "shadow", shadowStyle: { color: t.mode === "dark" ? "rgba(255,255,255,0.05)" : "rgba(0,0,0,0.04)" } }, valueFormatter: (v: number) => fmt(v) },
    xAxis: { type: "category", data: labels, axisLine: { lineStyle: { color: t.axis } }, axisTick: { show: false }, axisLabel: { ...axisLabel(t), hideOverlap: true } },
    yAxis: valueAxis(t, fmt),
    series: series.map((s, i) => ({
      name: s.name, type: "bar", stack: opts.stacked ? "total" : undefined,
      barMaxWidth: n > 20 ? 14 : 24, barGap: "12%",
      data: s.values.map((v, j) => {
        // Round only the data end: the top of the topmost non-zero segment in a stack.
        const isTop = !opts.stacked || series.slice(i + 1).every((x) => (x.values[j] ?? 0) === 0);
        const r = isTop ? (v >= 0 ? [4, 4, 0, 0] : [0, 0, 4, 4]) : 0;
        return { value: v, itemStyle: { borderRadius: r } };
      }),
      itemStyle: { color: s.color, borderColor: opts.stacked ? t.surface : undefined, borderWidth: opts.stacked ? 1 : 0 },
      emphasis: { focus: "none" },
      markLine: i === 0 && opts.markAt
        ? { silent: true, symbol: "none", lineStyle: { color: t.textSecondary, width: 1.5, type: [6, 4] }, label: { color: t.textSecondary, fontSize: 11, formatter: opts.markLabel ?? "", position: "insideEndTop" }, data: [{ xAxis: opts.markAt }] }
        : undefined,
    })),
  };
}

/** Horizontal stacked bars (one row per item), for cost build-ups such as the fully loaded cost of a pull request. */
export function hStackOption(t: ChartTheme, rows: string[], series: BarSeries[], fmt: Fmt): ChartOption {
  return {
    ...base(t),
    grid: { left: 8, right: 56, top: 40, bottom: 8, containLabel: true },
    legend: legend(t, "roundRect"),
    tooltip: { ...base(t).tooltip, trigger: "axis", axisPointer: { type: "shadow", shadowStyle: { color: t.mode === "dark" ? "rgba(255,255,255,0.05)" : "rgba(0,0,0,0.04)" } }, valueFormatter: (v: number) => fmt(v) },
    xAxis: { ...valueAxis(t, fmt), splitNumber: 3, axisLabel: { ...axisLabel(t), formatter: fmt, hideOverlap: true } },
    yAxis: { type: "category", inverse: true, data: rows, axisLine: { lineStyle: { color: t.axis } }, axisTick: { show: false }, axisLabel: { ...axisLabel(t), color: t.text, width: 140, overflow: "break" } },
    series: series.map((s, i) => ({
      name: s.name, type: "bar", stack: "total", barMaxWidth: 24,
      data: s.values.map((v, j) => {
        const isEnd = v !== 0 && series.slice(i + 1).every((x) => (x.values[j] ?? 0) === 0);
        const total = series.reduce((a, x) => a + (x.values[j] ?? 0), 0);
        return { value: v, itemStyle: { borderRadius: isEnd ? [0, 4, 4, 0] : 0 }, label: isEnd ? { show: true, position: "right", color: t.text, fontSize: 12, formatter: () => fmt(total) } : undefined };
      }),
      itemStyle: { color: s.color, borderColor: t.surface, borderWidth: 1 },
      emphasis: { focus: "none" },
    })),
  };
}

export interface BridgeBar {
  label: string;
  value: number;
  total?: boolean;
}

/** Horizontal bridge (waterfall): each step floats from the running total; totals start at zero in gray. */
export function bridgeOption(t: ChartTheme, bars: BridgeBar[], fmt: Fmt, signed: Fmt, narrow = false): ChartOption {
  let running = 0;
  const rows = bars.map((b) => {
    const start = b.total ? 0 : running;
    const end = b.total ? b.value : running + b.value;
    if (!b.total) running = end;
    return { ...b, start, end };
  });
  const values = rows.flatMap((r) => [r.start, r.end]);
  const lo = Math.min(0, ...values);
  const hi = Math.max(0, ...values);
  const pad = (hi - lo) * (narrow ? 0.6 : 0.3) || 1;
  return {
    ...base(t),
    grid: { left: 8, right: 16, top: 8, bottom: 8, containLabel: true },
    tooltip: {
      ...base(t).tooltip, trigger: "item",
      formatter: (p: { dataIndex: number }) => {
        const r = rows[p.dataIndex]!;
        return `<div style="max-width:280px;white-space:normal"><b>${escapeHtml(r.label)}</b><br/>${r.total ? fmt(r.value) : signed(r.value)}${r.total ? "" : `<br/><span style="color:${t.textSecondary}">Running total ${fmt(r.end)}</span>`}</div>`;
      },
    },
    xAxis: { ...valueAxis(t, fmt), min: lo < 0 ? Math.floor((lo - pad) / 5) * 5 : 0, max: Math.ceil((hi + pad) / 5) * 5 },
    yAxis: { type: "category", inverse: true, data: rows.map((r) => r.label), axisLine: { lineStyle: { color: t.axis } }, axisTick: { show: false }, axisLabel: { ...axisLabel(t), color: t.text, width: narrow ? 110 : 230, overflow: "break", lineHeight: 14 } },
    series: [{
      type: "custom",
      encode: { x: [1, 2], y: 0 },
      data: rows.map((r, i) => [i, r.start, r.end]),
      renderItem: (_params: unknown, api: CustomApi) => {
        const i = api.value(0) as number;
        const r = rows[i]!;
        const [x0, yc] = api.coord([api.value(1), i]);
        const [x1] = api.coord([api.value(2), i]);
        const h = Math.min(24, (api.size([0, 1]) as number[])[1]! * 0.6);
        const left = Math.min(x0!, x1!);
        const width = Math.max(Math.abs(x1! - x0!), 1);
        const goesRight = x1! >= x0!;
        const radius = width < 8 ? 0 : 4;
        const color = r.total ? t.neutral : r.value >= 0 ? t.up : t.down;
        // Labels go outside the bar end; a wide bar that points left keeps its label inside, clear of the axis labels.
        const label = r.total ? fmt(r.value) : signed(r.value);
        const inside = !goesRight && width > 64;
        // A short bar pointing left near the axis puts its label to the right instead, clear of the category labels.
        const [axisX] = api.coord([lo < 0 ? Math.floor((lo - pad) / 5) * 5 : 0, i]);
        const flip = !goesRight && !inside && left - 6 - label.length * 7 < axisX!;
        return {
          type: "group",
          children: [
            { type: "rect", shape: { x: left, y: yc! - h / 2, width, height: h, r: goesRight ? [0, radius, radius, 0] : [radius, 0, 0, radius] }, style: { fill: color } },
            { type: "text", silent: true, style: { x: inside ? left + 8 : goesRight || flip ? left + width + 6 : left - 6, y: yc!, text: label, fill: inside ? "#0b0b0b" : t.text, font: `${inside ? "600 " : ""}12px ${FONT}`, align: inside || goesRight || flip ? "left" : "right", verticalAlign: "middle" } },
          ],
        };
      },
    }],
  };
}

interface CustomApi {
  value: (dim: number) => number | string;
  coord: (v: (number | string)[]) => number[];
  size: (v: number[]) => number[] | number;
}
function escapeHtml(s: string): string {
  return s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
}
