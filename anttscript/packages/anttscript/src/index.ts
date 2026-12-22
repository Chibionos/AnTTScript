// The build your users get. Every promise does nothing here, and the comments
// tell bundlers they can drop the calls. `antt strip` removes them completely.
import type { AtMostOnce, Borrowed, Call, Contract, Contracted, Effect, Ghost, Once, Rules, Viewer } from "./types.ts";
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

/** This function finishes and never throws. With a condition, only when it holds. */
/* @__NO_SIDE_EFFECTS__ */ export function total(when?: boolean): void {}
/** This function throws only when `condition` held at the start. */
/* @__NO_SIDE_EFFECTS__ */ export function throwsOnlyIf(condition: boolean): void {}
/** A whole number, never below 0, that gets smaller on each turn of a loop or each call to itself. */
/* @__NO_SIDE_EFFECTS__ */ export function decreases(measure: number): void {}
/** This is true whenever the code gets here. In a loop, that's every turn. */
/* @__NO_SIDE_EFFECTS__ */ export function claim(name: string, condition: boolean): void {}
/** Taken as true without a check, and listed in every report. */
/* @__NO_SIDE_EFFECTS__ */ export function assume(reason: string, condition: boolean): void {}
/** A rule you haven't written yet. The check reports it, and never passes it. */
export const todo: (value: any) => boolean = () => true;
/** Arithmetic here gives whole numbers that JavaScript holds exactly. Nothing divides by zero, gives NaN or reads past a list. */
/* @__NO_SIDE_EFFECTS__ */ export function exact(): void {}
/** Everything this function does besides returning a value: while it runs, and later in the handlers it hands out. */
/* @__NO_SIDE_EFFECTS__ */ export function effects(allowed: { readonly now?: readonly Effect[]; readonly later?: readonly Effect[] }): void {}
/** Rules about the calls this function makes through its arguments: after every one of them, and once it is done. */
/* @__NO_SIDE_EFFECTS__ */ export function calls(rules: { readonly always?: Rules<readonly Call[]>; readonly end?: Rules<readonly Call[]> }): void {}
/** Each rule holds for the calls made after the function's AbortSignal fired, wherever it was waiting. */
/* @__NO_SIDE_EFFECTS__ */ export function canceled(rules: Rules<readonly Call[]>): void {}
/** `compare` is a real order: it agrees with itself both ways round, and in chains of three. */
/* @__NO_SIDE_EFFECTS__ */ export function order<T>(name: string, compare: (a: T, b: T) => number): void {}
/** `same` is a real equality. With `shown`, two values it calls the same also look the same. */
/* @__NO_SIDE_EFFECTS__ */ export function equality<T>(name: string, same: (a: T, b: T) => boolean, shown?: (value: T) => unknown): void {}
/** `is` accepts every valid `T`, and refuses one with a field missing or of the wrong kind. */
/* @__NO_SIDE_EFFECTS__ */ export function guard<T>(name: string, is: (value: unknown) => value is T): void {}

// These four do real work, or stand for the value itself. They aren't promises.
/** Marks a value that has to be used exactly once. */
export function once<T>(value: T): Once<T> { return value as unknown as Once<T>; }
/** Marks a value that may be thrown away, and never used twice. */
export function atMostOnce<T>(value: T): AtMostOnce<T> { return value as unknown as AtMostOnce<T>; }
/** Uses up a `Once` or `AtMostOnce`, and gives you what is inside. */
export function take<T>(value: Once<T> | AtMostOnce<T>): T { return value as unknown as T; }
/** Lends `value` to `use`, which may not keep it. */
export function lend<T, R>(value: T, use: (borrowed: Borrowed<T>) => R): R { return use(value as Borrowed<T>); }
