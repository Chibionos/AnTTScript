// What `antt check` loads in place of "anttscript". The checker rewrites each
// promise so that it arrives here with its name and place, then calls it.
import type { Contract, Contracted, Ghost, Rules, Viewer } from "./types.ts";
import type { ReactNode } from "react";
export { useWidth } from "./width.ts";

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
  policies: { type: string; rules: Record<string, (viewer: Viewer, row: any) => boolean> }[];
}
const files = new Map<string, Recorded>();
export function recorded(file: string): Recorded {
  let r = files.get(file);
  if (!r) files.set(file, (r = { keeps: [], laws: [], policies: [] }));
  return r;
}

export function requires(condition: boolean, where?: string): asserts condition { if (!condition) throw new RequiresBroken(where); }
export function __ensured<T>(rules: Rules<T>, where: string, value: T): T {
  for (const [name, rule] of Object.entries(rules)) if (rule(value) !== true) throw new EnsuresBroken(name, where, value);
  return value;
}
export function ensures(): never { throw new Error("the checker should have rewritten this ensures()"); }
export function keeps(rules: Rules<any>, type?: string, file?: string): void { recorded(file!).keeps.push({ type: type!, rules }); }
export function law(name: string, rule: (...args: any[]) => boolean, file?: string): void { recorded(file!).laws.push({ name, rule }); }
export function policy(rules: Record<string, (viewer: Viewer, row: any) => boolean>, type?: string, file?: string): void { recorded(file!).policies.push({ type: type!, rules }); }
export function ghost<T>(value: () => T): Ghost<T> { return { __ghost: value() }; }
export function reveal<T>(value: Ghost<T>): T { return value.__ghost; }
export function contract<P>(view: (props: P) => ReactNode, contract: Contract<P>): Contracted<P> { return { view, contract }; }
