// The build Node and bundlers pick under the "development" condition.
// `requires`, `claim`, `take` and `lend` can check themselves. The others need `antt check`.
export type * from "./types.ts";
export { useWidth } from "./width.ts";
export { assume, calls, canceled, contract, decreases, effects, ensures, equality, exact, guard, keeps, law, order, policy, throwsOnlyIf, todo, total } from "./index.ts";
export { atMostOnce, lend, once, take } from "./used.ts";
import type { Ghost } from "./types.ts";

export class PromiseBroken extends Error { override name = "PromiseBroken"; }
export function requires(condition: boolean): asserts condition {
  if (!condition) throw new PromiseBroken("a caller broke what this function requires");
}
export function ghost<T>(value: () => T): Ghost<T> { return { __ghost: value() }; }
export function reveal<T>(value: Ghost<T>): T { return value.__ghost; }
export function claim(name: string, condition: boolean): void { if (!condition) throw new PromiseBroken(`"${name}" was claimed here, and it isn't true`); }
