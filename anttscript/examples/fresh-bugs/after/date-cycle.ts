import { ensures } from "anttscript";

/** A time on a wall clock. `offset` is set when the clocks went back and one hour came twice. */
export interface Local { readonly day: 1 | 2 | 3; readonly hour: 1 | 9; readonly offset: 1 | 2 | null }
const summer = (day: number) => (day < 3 ? 2 : 1);
/** The hour a person sees, once it is turned into a moment and back. */
export const shown = (d: Local): number => d.hour - (d.offset ?? summer(d.day)) + summer(d.day);

export function nextDay(d: Local): Local {
  ensures<Local>({ sameTimeOfDay: r => r.offset === null || shown(r) === r.hour });
  return { ...d, offset: null, day: d.day === 1 ? 2 : 3 };
}
