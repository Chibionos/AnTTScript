// Small formulas, written as text that Z3 reads, and the values built from them.
import type ts from "ts-ast";

export type Term = string;
export const T = "true", F = "false";
export const not = (a: Term): Term => (a === T ? F : a === F ? T : a.startsWith("(not ") ? a.slice(5, -1) : `(not ${a})`);
export const and = (...all: Term[]): Term => { const l = [...new Set(all.filter(a => a !== T))]; return l.includes(F) ? F : !l.length ? T : l.length === 1 ? l[0]! : `(and ${l.join(" ")})`; };
export const or = (...all: Term[]): Term => { const l = [...new Set(all.filter(a => a !== F))]; return l.includes(T) ? T : !l.length ? F : l.length === 1 ? l[0]! : `(or ${l.join(" ")})`; };
export const implies = (a: Term, b: Term): Term => (a === T ? b : a === F || b === T ? T : `(=> ${a} ${b})`);
export const same = (a: Term, b: Term): Term => (a === b ? T : isNumber(a) && isNumber(b) ? F : `(= ${a} ${b})`);
export const ite = (c: Term, a: Term, b: Term): Term => (c === T || a === b ? a : c === F ? b : `(ite ${c} ${a} ${b})`);
export const whole = (n: number | bigint): Term => (n < 0 ? `(- ${String(n).slice(1)})` : String(n));
const isNumber = (t: Term) => /^\d+$|^\(- \d+\)$/.test(t);
export const value = (t: Term): bigint | null => (!isNumber(t) ? null : t.startsWith("(") ? -BigInt(t.slice(3, -1)) : BigInt(t));
const fold = (op: string, a: Term, b: Term, f: (x: bigint, y: bigint) => bigint): Term => { const x = value(a), y = value(b); return x !== null && y !== null ? whole(f(x, y)) : `(${op} ${a} ${b})`; };
export const plus = (a: Term, b: Term): Term => (a === "0" ? b : b === "0" ? a : fold("+", a, b, (x, y) => x + y));
export const minus = (a: Term, b: Term): Term => (b === "0" ? a : a === b ? "0" : fold("-", a, b, (x, y) => x - y));
export const times = (a: Term, b: Term): Term => fold("*", a, b, (x, y) => x * y);
export const less = (a: Term, b: Term): Term => { const x = value(a), y = value(b); return x !== null && y !== null ? (x < y ? T : F) : a === b ? F : `(< ${a} ${b})`; };
export const most = (a: Term, b: Term): Term => { const x = value(a), y = value(b); return x !== null && y !== null ? (x <= y ? T : F) : a === b ? T : `(<= ${a} ${b})`; };
export const inside = (i: Term, len: Term): Term => and(most("0", i), less(i, len));

/** Which object this is. A `made` one is new, so it can't be one that was given. `many` marks one made inside a list. */
export type Id = { ref: Term } | { made: number; many: boolean };
export interface Fn { k: "fn"; node: ts.FunctionLikeDeclaration; env: Env; name: string }
export type Sym =
  | { k: "num" | "str" | "bool" | "opaque"; t: Term } | { k: "null" } | { k: "undef" }
  | { k: "obj"; id: Id; keys: readonly string[]; get(name: string): Sym }
  | { k: "arr"; id: Id; len: Term; at(i: Term): Sym }
  | Fn | { k: "ghost"; v: Sym }
  | { k: "any"; alts: { g: Term; v: Sym }[] };
export type Env = Map<ts.Symbol, Sym>;
export const num = (t: Term): Sym => ({ k: "num", t }), bool = (t: Term): Sym => ({ k: "bool", t }), str = (t: Term): Sym => ({ k: "str", t });
export const undef: Sym = { k: "undef" }, nil: Sym = { k: "null" };

/** It can't be proved, and this says why. Never a claim that it is false. */
export class CantProve extends Error {}
export const cant = (why: string): never => { throw new CantProve(why); };

export const alts = (v: Sym): { g: Term; v: Sym }[] => (v.k === "any" ? v.alts.flatMap(a => alts(a.v).map(b => ({ g: and(a.g, b.g), v: b.v }))) : [{ g: T, v }]).filter(a => a.g !== F);
/** `a` when `c` holds, and `b` when it doesn't. */
export function pick(c: Term, a: Sym, b: Sym): Sym {
  if (c === T || a === b) return a;
  if (c === F) return b;
  if (a.k === b.k && (a.k === "num" || a.k === "str" || a.k === "bool" || a.k === "opaque")) return { k: a.k, t: ite(c, a.t, (b as { t: Term }).t) };
  if (a.k === b.k && (a.k === "null" || a.k === "undef")) return a;
  return join([{ g: c, v: a }, { g: not(c), v: b }]);
}
/** Values that each hold under their own condition, with like ones put together. */
export function join(list: { g: Term; v: Sym }[]): Sym {
  const flat = list.flatMap(x => alts(x.v).map(a => ({ g: and(x.g, a.g), v: a.v }))).filter(a => a.g !== F), out: { g: Term; v: Sym }[] = [];
  for (const x of flat) {
    const like = out.find(o => o.v.k === x.v.k && ["num", "str", "bool", "opaque", "null", "undef"].includes(x.v.k));
    if (like) { if ("t" in like.v && "t" in x.v) like.v = { k: like.v.k, t: ite(x.g, x.v.t, like.v.t) } as Sym; like.g = or(like.g, x.g); } else out.push({ ...x });
  }
  return out.length === 1 ? out[0]!.v : { k: "any", alts: out };
}

export function truthy(v: Sym): Term {
  switch (v.k) {
    case "bool": return v.t;
    case "num": return not(same(v.t, "0"));
    case "str": return not(same(v.t, 'lit_'));
    case "null": case "undef": return F;
    case "any": return or(...alts(v).map(a => and(a.g, truthy(a.v))));
    case "opaque": return cant("it tests a value of any type at all");
    default: return T;
  }
}
/** `===` */
export function identical(a: Sym, b: Sym): Term {
  if (a.k === "any" || b.k === "any") return or(...alts(a).flatMap(x => alts(b).map(y => and(x.g, y.g, identical(x.v, y.v)))));
  if (a.k !== b.k) return F;
  if ("t" in a && "t" in b) return same(a.t, b.t);
  if (a.k === "null" || a.k === "undef") return T;
  if ((a.k === "obj" || a.k === "arr") && (b.k === "obj" || b.k === "arr")) {
    if ("ref" in a.id && "ref" in b.id) return same(a.id.ref, b.id.ref);
    if ("made" in a.id && "made" in b.id) { if (a.id.many || b.id.many) return cant("it compares two objects that were made inside a list"); return a.id.made === b.id.made ? T : F; }
    return F;
  }
  return cant("it compares two functions");
}
