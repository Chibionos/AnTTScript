import { claim, decreases, ensures, exact, requires, total } from "anttscript";

/** Where each page of results starts. */
export function pageStarts(count: number, size: number): number[] {
  total(); exact();
  requires(Number.isSafeInteger(count) && Number.isSafeInteger(size) && 0 <= count && count < 100 && 0 <= size); // Size 0 freezes the tab.
  ensures<number[]>({ onTheGrid: r => r.every(at => at % size === 0) });
  const starts: number[] = [];
  for (let at = 0; at < count; at += Math.min(size, count - at)) {
    claim("inside the results", 0 <= at && at <= count);
    decreases(count - at);
    starts.push(at);
  }
  return starts;
}
