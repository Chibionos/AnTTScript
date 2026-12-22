// The build your users get. Every promise does nothing here, and the comments
// tell bundlers they can drop the calls. `antt strip` removes them completely.
import type { Contract, Contracted, Ghost, Rules, Viewer } from "./types.ts";
import type { ReactNode } from "react";
export type * from "./types.ts";
export { useWidth } from "./width.ts";

/** Every caller must make `condition` true. TypeScript narrows on it. */
/* @__NO_SIDE_EFFECTS__ */ export function requires(condition: boolean): asserts condition {}
/** Each rule holds for the value this function returns. */
/* @__NO_SIDE_EFFECTS__ */ export function ensures<T>(rules: Rules<NoInfer<T>>): void {}
/** Each rule holds for every value of the interface `T` that checked code makes. */
/* @__NO_SIDE_EFFECTS__ */ export function keeps<T>(rules: Rules<NoInfer<T>>): void {}
/** The rule holds for all arguments. */
/* @__NO_SIDE_EFFECTS__ */ export function law<A extends readonly unknown[]>(name: string, rule: (...args: A) => boolean): void {}
/** A value only promises can read, through `reveal`. */
/* @__NO_SIDE_EFFECTS__ */ export function ghost<T>(value: () => T): Ghost<T> { return undefined as unknown as Ghost<T>; }
/* @__NO_SIDE_EFFECTS__ */ export function reveal<T>(value: Ghost<T>): T { return undefined as T; }
/** A field may be shown only to a viewer who passes its rule. */
/* @__NO_SIDE_EFFECTS__ */ export function policy<T>(rules: { readonly [K in keyof T]?: (viewer: Viewer, row: T) => boolean }): void {}
/** Pictures, styles and layout rules for one component. Lives in its own file. */
/* @__NO_SIDE_EFFECTS__ */ export function contract<P>(view: (props: P) => ReactNode, contract: Contract<NoInfer<P>>): Contracted<P> { return { view, contract }; }
