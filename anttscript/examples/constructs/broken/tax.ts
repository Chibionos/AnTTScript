import { ensures, exact, requires } from "anttscript";

export function withTax(cents: number): number {
  exact();
  requires(Number.isSafeInteger(cents) && 0 <= cents && cents < 1_000_000_000);
  ensures<number>({ whole: r => Number.isSafeInteger(r), notLess: r => r >= cents });
  return Math.round(cents * 1.08); // 1.08 isn't exactly 1.08 in JavaScript.
}
