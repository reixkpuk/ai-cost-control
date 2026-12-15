/** Months of the model: actuals January 2025 to November 2026, forecast December 2026 to December 2027. */
export const FIRST_MONTH = "2025-01";
export const LAST_ACTUAL = "2026-11";
export const LAST_MONTH = "2027-12";

export const MONTHS: readonly string[] = (() => {
  const out: string[] = [];
  for (let y = 2025; y <= 2027; y++) for (let m = 1; m <= 12; m++) out.push(`${y}-${String(m).padStart(2, "0")}`);
  return out;
})();

export const YEARS = [2025, 2026, 2027] as const;
export type Year = (typeof YEARS)[number];

/** 0 for January 2025. */
export const monthIndex = (month: string): number => {
  const i = MONTHS.indexOf(month);
  if (i < 0) throw new Error(`Unknown month ${month}`);
  return i;
};
export const isActual = (month: string): boolean => month <= LAST_ACTUAL;
export const yearOf = (month: string): number => Number(month.slice(0, 4));
export const LAST_ACTUAL_INDEX = monthIndex(LAST_ACTUAL);
