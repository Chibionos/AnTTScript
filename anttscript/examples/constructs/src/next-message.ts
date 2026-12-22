import { ensures, exact, requires } from "anttscript";

/** The id to ask for next. Large ids round to a neighbour, and a message is skipped. */
export function after(id: number): number {
  exact();
  requires(Number.isSafeInteger(id) && id < Number.MAX_SAFE_INTEGER);
  ensures<number>({ next: r => r > id });
  return id + 1;
}
