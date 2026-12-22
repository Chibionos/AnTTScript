import { ensures, exact } from "anttscript";

/** Reads the quantity box, which can be empty. */
export function lineTotal(text: string, cents: 250 | 1999): number {
  exact();
  ensures<number>({ real: r => r >= 0 });
  const n = Number.parseInt(text, 10);
  return Number.isNaN(n) || n < 0 || n > 999 ? 0 : n * cents;
}
