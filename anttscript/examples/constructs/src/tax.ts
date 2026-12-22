import { ensures, exact, requires } from "anttscript";

export function withTax(cents: number): number {
  exact();
  requires(Number.isSafeInteger(cents) && 0 <= cents && cents < 1_000_000_000);
  ensures<number>({ whole: r => Number.isSafeInteger(r), notLess: r => r >= cents });
  return cents + Math.round((cents * 8) / 100);
}
