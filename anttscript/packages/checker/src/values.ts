// Makes small values from a TypeScript type, smallest first. Bugs in screens
// usually show up with two or three items, so small lists go a long way.
import ts from "ts-ast";

export interface Values { size: number; at(i: number): unknown }
export const invalid = Symbol("breaks a keeps rule");
export class NoValues extends Error {}
export type Filter = (typeName: string, value: unknown) => boolean;

const MAX = Number.MAX_SAFE_INTEGER;
const times = (a: number, b: number) => Math.min(MAX, a * b);
const list = (items: unknown[]): Values => ({ size: items.length, at: i => items[i] });

export function valuesFor(type: ts.Type, checker: ts.TypeChecker, node: ts.Node, filter: Filter, depth = 0): Values {
  const F = ts.TypeFlags;
  if (depth > 6) throw new NoValues("the type is nested too deep");
  if (type.flags & (F.Any | F.Unknown)) throw new NoValues(`${checker.typeToString(type)} could be anything`);
  if (type.isStringLiteral() || type.isNumberLiteral()) return list([type.value]);
  if (type.flags & F.BooleanLiteral) return list([checker.typeToString(type) === "true"]);
  if (type.flags & F.Null) return list([null]);
  if (type.flags & (F.Undefined | F.Void)) return list([undefined]);
  if (type.isUnion()) {
    const parts = type.types.map(t => valuesFor(t, checker, node, filter, depth)), size = parts.reduce((n, p) => Math.min(MAX, n + p.size), 0);
    const alias = type.aliasSymbol?.name;
    return { size, at(i) {
      for (const p of parts) { if (i < p.size) { const v = p.at(i); return v === invalid || !alias || filter(alias, v) ? v : invalid; } i -= p.size; }
      throw new RangeError();
    } };
  }
  if (type.flags & F.String) return list(["a", "b", ""]);
  if (type.flags & F.Number) return list([0, 1, 2, 3, -1]);
  if (type.flags & F.Boolean) return list([false, true]);
  if (type.getCallSignatures().length) throw new NoValues("it takes a function");
  if (checker.isTupleType(type)) return record(checker.getTypeArguments(type as ts.TypeReference).map((t, i) => [String(i), valuesFor(t, checker, node, filter, depth + 1)]), v => Object.values(v));
  if (checker.isArrayType(type)) {
    const element = checker.getTypeArguments(type as ts.TypeReference)[0]!, e = valuesFor(element, checker, node, filter, depth + 1);
    // Every list of up to three when elements are simple. Otherwise a spread of different ones.
    const variants = [0, 1, 2, 3].map(len => (len === 0 ? 1 : e.size <= 5 ? e.size ** len : Math.min(e.size, 5)));
    return { size: variants.reduce((a, b) => a + b, 0), at(i) {
      let len = 0;
      while (i >= variants[len]!) i -= variants[len++]!;
      const out: unknown[] = [];
      for (let k = 0; k < len; k++) { out.push(e.size <= 5 ? e.at(Math.floor(i / e.size ** k) % e.size) : e.at((i * Math.ceil(e.size / 5) + k * (1 + Math.floor(e.size / 3))) % e.size)); }
      if (out.includes(invalid)) return invalid;
      return out.map((v, k) => (typeof v === "object" && v !== null && !Array.isArray(v) ? unique({ ...v }, k) : v));
    } };
  }
  if (type.flags & F.Object || type.isIntersection()) {
    const props = checker.getPropertiesOfType(type).filter(p => !p.name.startsWith("__@"));
    const fields = props.map((p): [string, Values] => {
      const t = checker.getTypeOfSymbolAtLocation(p, node);
      return [p.name, valuesFor(t, checker, node, filter, depth + 1)];
    });
    const name = type.aliasSymbol?.name ?? type.symbol?.name ?? "";
    return record(fields, v => (filter(name, v) ? v : invalid));
  }
  throw new NoValues(`it can't make a ${checker.typeToString(type)}`);
}

function record(fields: [string, Values][], done: (v: Record<string, unknown>) => unknown): Values {
  const size = fields.reduce((n, [, v]) => times(n, v.size), 1);
  return { size, at(i) {
    const out: Record<string, unknown> = {};
    for (const [k, v] of fields) {
      const x = v.at(i % v.size);
      if (x === invalid) return invalid;
      i = Math.floor(i / v.size);
      if (x !== undefined) out[k] = x;
    }
    return done(out);
  } };
}
/** Items in one list get different ids, as they would in a real app. */
function unique(v: Record<string, unknown>, k: number): Record<string, unknown> {
  for (const key of ["id", "key"]) { if (typeof v[key] === "string") v[key] = "abc"[k]; else if (typeof v[key] === "number") v[key] = k + 1; }
  return v;
}

/** Up to `cap` positions: all of them when they fit, otherwise the first ones and an even spread. */
export function* positions(size: number, cap: number): Generator<number> {
  if (size <= cap) { for (let i = 0; i < size; i++) yield i; return; }
  const head = Math.floor(cap / 4);
  for (let i = 0; i < head; i++) yield i;
  let s = 1;
  for (let i = head; i < cap; i++) { s = (s * 48271) % 2147483647; yield Math.floor((s / 2147483647) * size); }
}
