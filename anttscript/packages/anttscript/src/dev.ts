// The build Node and bundlers pick under the "development" condition.
// Only `requires` can check itself. The others need `antt check`.
export type * from "./types.ts";
export { useWidth } from "./width.ts";
export { contract, ensures, keeps, law, policy } from "./index.ts";
import type { Ghost } from "./types.ts";

export class PromiseBroken extends Error { override name = "PromiseBroken"; }
export function requires(condition: boolean): asserts condition {
  if (!condition) throw new PromiseBroken("a caller broke what this function requires");
}
export function ghost<T>(value: () => T): Ghost<T> { return { __ghost: value() }; }
export function reveal<T>(value: Ghost<T>): T { return value.__ghost; }
