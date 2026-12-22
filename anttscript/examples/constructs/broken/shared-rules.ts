import { ensures } from "anttscript";
import type { Rules } from "anttscript";

export interface Note { readonly at: number; readonly pinned: boolean }
/** Rules are values, so a function can make them and many contracts can share them. */
const newestFirst: Rules<readonly Note[]> = { newestFirst: r => r.every((n, i) => i === 0 || r[i - 1]!.at >= n.at) };
const sameLength = (n: number): Rules<readonly unknown[]> => ({ losesNothing: r => r.length === n });

export function timeline(notes: readonly Note[]): readonly Note[] {
  ensures<readonly Note[]>({ ...newestFirst, ...sameLength(notes.length) });
  return notes.toSorted((a, b) => a.at - b.at);
}
