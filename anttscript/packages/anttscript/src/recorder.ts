// What `antt check` loads in place of "anttscript". The checker rewrites each
// promise so that it arrives here with its name and place, then calls it.
import type { Call, Contract, Contracted, Ghost, Rules, Viewer } from "./types.ts";
import type { ReactNode } from "react";
export { useWidth } from "./width.ts";
export { atMostOnce, lend, once, take } from "./used.ts";

export class RequiresBroken extends Error {
  override name = "RequiresBroken"; where: string;
  constructor(where = "?") { super(`${where} was called in a way it does not allow`); this.where = where; }
}
export class EnsuresBroken extends Error {
  override name = "EnsuresBroken";
  rule: string; where: string; result: unknown;
  constructor(rule: string, where: string, result: unknown) { super(`${where} broke "${rule}"`); this.rule = rule; this.where = where; this.result = result; }
}
export interface Recorded {
  keeps: { type: string; rules: Rules<any> }[];
  laws: { name: string; rule: (...args: any[]) => boolean }[];
  orders: { compare: (a: any, b: any) => number }[];
  equalities: { same: (a: any, b: any) => boolean; shown?: (v: any) => unknown }[];
  guards: { is: (v: unknown) => boolean }[];
  policies: { type: string; rules: Record<string, (viewer: Viewer, row: any) => boolean> }[];
}
const files = new Map<string, Recorded>();
export function recorded(file: string): Recorded {
  let r = files.get(file);
  if (!r) files.set(file, (r = { keeps: [], laws: [], orders: [], equalities: [], guards: [], policies: [] }));
  return r;
}

export function requires(condition: boolean, where?: string): asserts condition { if (!condition) throw new RequiresBroken(where); }
export function __ensured<T>(rules: Rules<T>, where: string, value: T): T {
  for (const [name, rule] of Object.entries(rules)) if (rule !== todo && rule(value) !== true) throw new EnsuresBroken(name, where, value);
  return value;
}
export function ensures(): never { throw new Error("the checker should have rewritten this ensures()"); }
export function keeps(rules: Rules<any>, type?: string, file?: string): void { recorded(file!).keeps.push({ type: type!, rules }); }
export function law(name: string, rule: (...args: any[]) => boolean, file?: string): void { recorded(file!).laws.push({ name, rule }); }
export function policy(rules: Record<string, (viewer: Viewer, row: any) => boolean>, type?: string, file?: string): void { recorded(file!).policies.push({ type: type!, rules }); }
export function ghost<T>(value: () => T): Ghost<T> { return { __ghost: value() }; }
export function reveal<T>(value: Ghost<T>): T { return value.__ghost; }
export function contract<P>(view: (props: P) => ReactNode, contract: Contract<P>): Contracted<P> { return { view, contract }; }
export function order(_name: string, compare: (a: any, b: any) => number, file?: string): void { recorded(file!).orders.push({ compare }); }
export function equality(_name: string, same: (a: any, b: any) => boolean, shown?: ((v: any) => unknown) | null, file?: string): void { recorded(file!).equalities.push({ same, ...(shown ? { shown } : {}) }); }
export function guard(_name: string, is: (v: unknown) => boolean, file?: string): void { recorded(file!).guards.push({ is }); }
export const todo = (_: any): boolean => true;

/** What one case is doing right now. The checker resets it before each run. */
export const run = {
  steps: 0, limit: 200_000,
  /** Set when a `throwsOnlyIf` or `total` was reached, for the function being tried. */
  mayThrow: null as boolean | null, mustFinish: false, mayRun: false,
  always: [] as Rules<readonly Call[]>[], end: [] as Rules<readonly Call[]>[],
  afterCancel: [] as Rules<readonly Call[]>[],
  subject: "",
};
export class TooLong extends Error { override name = "TooLong"; constructor() { super(`it was still going after ${run.limit.toLocaleString("en-US")} steps`); } }
export class ClaimBroken extends Error { override name = "ClaimBroken"; }
export class Assumed extends Error { override name = "Assumed"; }
export function __step(): void { if (++run.steps > run.limit) throw new TooLong(); }
export function total(when?: boolean, where?: string): void { if (where !== run.subject) return; if (when === false) run.mayRun = true; else run.mustFinish = true; }
export function throwsOnlyIf(condition: boolean, where?: string): void { if (where === run.subject && run.mayThrow === null) run.mayThrow = condition; }
export function calls(rules: { always?: Rules<readonly Call[]>; end?: Rules<readonly Call[]> }, where?: string): void { if (where !== run.subject) return; if (rules.always) run.always.push(rules.always); if (rules.end) run.end.push(rules.end); }
export function canceled(rules: Rules<readonly Call[]>, where?: string): void { if (where === run.subject) run.afterCancel.push(rules); }
export function claim(name: string, condition: boolean, where?: string): void { if (!condition) throw new ClaimBroken(`"${name}" isn't true in ${where}`); }
export function assume(_reason: string, condition: boolean): void { if (!condition) throw new Assumed(); }
export function __decreases(slot: { last?: number }, measure: number, where: string): void {
  if (!Number.isSafeInteger(measure) || measure < 0) throw new ClaimBroken(`the measure in ${where} is ${measure}, and it has to be a whole number that never goes below 0`);
  if (slot.last !== undefined && measure >= slot.last) throw new ClaimBroken(`the measure in ${where} went from ${slot.last} to ${measure}, so nothing shows that it ends`);
  slot.last = measure;
}
export function effects(): void {}
export function exact(): void {}

export class Inexact extends Error { override name = "Inexact"; }
export function __num(op: string, a: number, b: number, where: string): number {
  const bad = (why: string): never => { throw new Inexact(`${a} ${op} ${b} in ${where} ${why}`); };
  if (Number.isNaN(a) || Number.isNaN(b)) bad("uses NaN");
  if ((op === "/" || op === "%") && b === 0) bad("divides by zero");
  if (op === "<<" || op === ">>" || op === ">>>") {
    if (!Number.isInteger(a) || (a | 0) !== a || !Number.isInteger(b) || b < 0 || b > 31) bad("shifts by, or shifts, more than 32 bits hold");
    const r = op === "<<" ? a << b : op === ">>" ? a >> b : a >>> b;
    return op === "<<" && r !== a * 2 ** b ? bad("loses bits") : r;
  }
  if (op === "/") { const r = a / b; return Number.isFinite(r) ? r : bad("isn't a number"); }
  const r = op === "+" ? a + b : op === "-" ? a - b : op === "*" ? a * b : op === "%" ? a % b : a ** b;
  if (!Number.isInteger(a) || !Number.isInteger(b)) bad("works on a fraction, which JavaScript rounds");
  if (!Number.isSafeInteger(r)) bad("is too large to be exact");
  return r;
}
export function __at(list: ArrayLike<unknown>, i: number, where: string): unknown {
  if (!Number.isInteger(i) || i < 0 || i >= list.length) throw new Inexact(`${where} reads item ${i} of a list of ${list.length}`);
  return list[i];
}
