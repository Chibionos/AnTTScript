import { ensures, exact, requires } from "anttscript";

/** How full the bar is, from 0 to 100. */
export function percent(done: number, all: number): number {
  exact();
  requires(Number.isSafeInteger(done) && Number.isSafeInteger(all) && 0 <= done && done <= all && all < 1_000_000_000);
  ensures<number>({ fits: r => 0 <= r && r <= 100 });
  if (all === 0) return 100;
  return Math.floor((done * 100) / all);
}
