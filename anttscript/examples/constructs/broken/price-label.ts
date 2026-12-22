import { ensures, throwsOnlyIf } from "anttscript";

export function priceLabel(cents: number): string {
  throwsOnlyIf(cents < 0);
  ensures<string>({ dollars: r => r.startsWith("$") });
  if (cents <= 0) throw new RangeError("a price can't be negative");
  return `$${(cents / 100).toFixed(2)}`;
}
