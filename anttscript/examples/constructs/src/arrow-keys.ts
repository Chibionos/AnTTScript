import { requires, total } from "anttscript";

/** Moves the highlight in a menu. \`select\` may only be called with a row that exists. */
export function press(key: "up" | "down", at: number, rows: readonly string[]): string {
  total();
  requires(Number.isInteger(at) && 0 <= at && at < rows.length);
  const select = (i: number): string => { requires(0 <= i && i < rows.length); return rows[i]!; };
  return select(key === "down" ? Math.min(at + 1, rows.length - 1) : Math.max(at - 1, 0));
}
