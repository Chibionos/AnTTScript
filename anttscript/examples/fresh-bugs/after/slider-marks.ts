import { ensures, requires } from "anttscript";

/** Where a slider draws a mark for each step. */
export function marks(min: number, max: number, step: number): number[] {
  requires(step >= 0.1 && max >= min && min >= 0);
  ensures<number[]>({ noneIsMissing: r => max - r.at(-1)! < step * 0.999 });
  return Array.from({ length: Math.floor((max - min) / step + 1e-9) + 1 }, (_, i) => min + step * i);
}
