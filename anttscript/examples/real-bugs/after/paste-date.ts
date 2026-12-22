import { law } from "anttscript";

export interface Day { readonly year: 2025 | 2026; readonly month: 1 | 2 | 12; readonly day: 1 | 3 | 28 }
export type Order = "day first" | "month first";

/** What the field shows. */
export const shown = (d: Day, order: Order): string =>
  (order === "day first" ? [d.day, d.month, d.year] : [d.month, d.day, d.year]).join("/");

/** What a paste into the field gives. */
export function pasted(text: string, order: Order): { year: number; month: number; day: number } | null {
  const parts = text.split(/[-/]/).map(Number), [a, b, c] = parts;
  const [year, month, day] = text.includes("-") ? parts : order === "day first" ? [c, b, a] : [c, a, b];
  return year && month && day ? { year, month, day } : null;
}
law("whatItShowsCanBePasted", (d: Day, order: Order) => {
  const back = pasted(shown(d, order), order);
  return back !== null && back.year === d.year && back.month === d.month && back.day === d.day;
});
