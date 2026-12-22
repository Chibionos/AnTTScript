import { law } from "anttscript";

/** Whether two thumbs are far enough apart. */
export const farEnough = (low: number, high: number, gap: number): boolean =>
  high - low >= gap - Math.max(Math.abs(low), Math.abs(high), gap) * Number.EPSILON * 4;

const step = 0.1;
law("exactlyTheGapIsEnough", (at: 0 | 1 | 2 | 3 | 7, steps: 1 | 2 | 3) => farEnough(at * step, (at + steps) * step, steps * step));
law("lessIsNot", (at: 0 | 1 | 2 | 3 | 7, steps: 1 | 2 | 3) => !farEnough(at * step, (at + steps - 1) * step, steps * step));
