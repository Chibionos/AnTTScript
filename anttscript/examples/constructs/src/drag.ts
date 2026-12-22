import { ensures, requires } from "anttscript";

/** Moves one item of any kind of list. */
export function move<T>(list: readonly T[], from: number, to: number): T[] {
  requires(Number.isInteger(from) && Number.isInteger(to) && 0 <= from && from < list.length && 0 <= to && to < list.length);
  ensures<T[]>({ landed: r => r[to] === list[from], losesNothing: r => r.length === list.length && list.every(x => r.includes(x)) });
  const rest = list.toSpliced(from, 1);
  return rest.toSpliced(to, 0, list[from]!);
}
