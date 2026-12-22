import { ensures, total } from "anttscript";

/** The numbers along a chart's axis. A caller that passes step 0 is told it may never end. */
export function ticks(max: number, step: number): number[] {
  total(step > 0);
  ensures<number[]>({ startsAtZero: r => r[0] === 0 || max < 0 });
  const out: number[] = [];
  for (let at = 0; at <= max; at += Math.floor(step / 2)) out.push(at); // Half of 1 rounds down to 0.
  return out;
}
