import { calls } from "anttscript";

/** Gives React the next value. React may run it more than once, so it may not call anything. */
export function nextValue(before: number, wanted: number, onCommit: (value: number) => void): number {
  calls({ always: { justAnAnswer: log => log.length === 0 } });
  if (wanted !== before) onCommit(wanted);
  return wanted;
}
export function keyPress(value: number, wanted: number, set: (next: (before: number) => number) => void, onCommit: (value: number) => void): void {
  calls({ always: { commitsOnce: log => log.filter(c => c.name === "onCommit").length <= 1 } });
  set(before => nextValue(before, wanted, onCommit));
}
