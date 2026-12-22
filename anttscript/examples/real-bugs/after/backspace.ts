import { calls } from "anttscript";

/** Backspace in an empty search box takes off the last value. */
export function backspace(values: readonly string[], onChange: (next: readonly string[], removed: string) => void): void {
  calls({ always: { removedWasThere: log => log.every(c => values.includes(c.args[1] as string)) } });
  const last = values[values.length - 1];
  if (last !== undefined) onChange(values.slice(0, -1), last);
}
