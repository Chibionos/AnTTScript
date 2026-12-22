// Makes small values from a TypeScript type, smallest first. Bugs in screens
// usually show up with two or three items, so small lists go a long way.
import ts from "ts-ast";

export interface Values { size: number; at(i: number): unknown; /** There were too many, so this is a spread of them. */ sampled?: true }
export const invalid = Symbol("breaks a keeps rule");
export class NoValues extends Error {}
/** A type that holds itself has to stop somewhere. */
class TooDeep extends NoValues {}
export type Filter = (typeName: string, value: unknown) => boolean;

export interface Options {
  numbers?: readonly number[];
  /** Makes a function that records its calls and answers with one of these. */
  stub?: (answer: { value: unknown } | { fails: true }, waits: boolean) => unknown;
  /** Makes the signal that says the work was canceled. */
  signal?: () => AbortSignal;
}

const MAX = Number.MAX_SAFE_INTEGER;
const times = (a: number, b: number) => Math.min(MAX, a * b);
const list = (items: unknown[]): Values => ({ size: items.length, at: i => items[i] });

export function valuesFor(type: ts.Type, checker: ts.TypeChecker, node: ts.Node, filter: Filter, depth = 0, opts: Options = {}): Values {
  const F = ts.TypeFlags;
  if (depth > 5) throw new TooDeep("the type is nested too deep");
  if (type.flags & (F.Any | F.Unknown)) throw new NoValues(`${checker.typeToString(type)} could be anything`);
  if (type.isStringLiteral() || type.isNumberLiteral()) return list([type.value]);
  if (type.flags & F.BooleanLiteral) return list([checker.typeToString(type) === "true"]);
  if (type.flags & F.Null) return list([null]);
  if (type.flags & (F.Undefined | F.Void)) return list([undefined]);
  // A generic function can't look inside a T, so any few different values stand for it.
  if (type.flags & F.TypeParameter) { const c = checker.getBaseConstraintOfType(type); return c && !(c.flags & (F.Any | F.Unknown)) ? valuesFor(c, checker, node, filter, depth, opts) : list(["a", "b", "c"]); }
  if (type.isUnion()) {
    const parts = type.types.flatMap(t => { try { return [valuesFor(t, checker, node, filter, depth, opts)]; } catch (e) { if (e instanceof TooDeep) return []; throw e; } }), size = parts.reduce((n, p) => Math.min(MAX, n + p.size), 0);
    const alias = type.aliasSymbol?.name;
    if (!parts.length) throw new TooDeep("the type is nested too deep");
    return { ...spread(parts), size, at(i) {
      for (const p of parts) { if (i < p.size) { const v = p.at(i); return v === invalid || !alias || filter(alias, v) ? v : invalid; } i -= p.size; }
      throw new RangeError();
    } };
  }
  if (type.flags & F.String) return list(["a", "b", ""]);
  if (type.flags & F.Number) return list([...(opts.numbers ?? [0, 1, 2, 3, -1])]);
  if (type.flags & F.Boolean) return list([false, true]);
  if (type.symbol?.name === "AbortSignal" && opts.signal) { const signal = opts.signal; return { size: 1, at: () => signal() }; }
  const calls = type.getCallSignatures();
  if (calls.length) {
    if (!opts.stub || calls.length > 1) throw new NoValues("it takes a function");
    const stub = opts.stub, declared = checker.getReturnTypeOfSignature(calls[0]!), waited = declared.symbol?.name === "Promise" ? checker.getAwaitedType(declared) ?? declared : null;
    const answers = valuesFor(waited ?? declared, checker, node, filter, depth + 1, opts), few = Math.min(answers.size, 3);
    return { size: few + (waited ? 1 : 0), at(i) {
      if (i === few) return stub({ fails: true }, true);
      const value = answers.at(i);
      return value === invalid ? invalid : stub({ value }, !!waited);
    } };
  }
  if (checker.isTupleType(type)) return record(checker.getTypeArguments(type as ts.TypeReference).map((t, i) => [String(i), valuesFor(t, checker, node, filter, depth + 1, opts)]), v => Object.values(v));
  if (checker.isArrayType(type)) {
    const element = checker.getTypeArguments(type as ts.TypeReference)[0]!;
    let e: Values;
    try { e = valuesFor(element, checker, node, filter, depth + 1, opts); } catch (err) { if (err instanceof TooDeep) return { ...list([[]]), sampled: true }; throw err; }
    // Every list of up to three, or a spread of them when that is too many. Deep inside another value, fewer.
    const most = depth > 1 ? 60 : 1500, variants = [0, 1, 2, 3].map(len => Math.min(e.size ** len, most));
    return { ...(e.sampled || e.size ** 3 > most ? { sampled: true as const } : {}), size: variants.reduce((a, b) => a + b, 0), at(i) {
      let len = 0;
      while (i >= variants[len]!) i -= variants[len++]!;
      const out: unknown[] = [];
      const every = e.size ** len <= most;
      for (let k = 0, r = i; k < len; k++) { if (every) out.push(e.at(Math.floor(i / e.size ** k) % e.size)); else { r = (r * 48271 + 11 + k) % 2147483647; out.push(e.at(Math.floor((r / 2147483647) * e.size))); } }
      if (out.includes(invalid)) return invalid;
      return out.map((v, k) => (typeof v === "object" && v !== null && !Array.isArray(v) ? unique({ ...v }, k) : v));
    } };
  }
  if (type.flags & F.Object || type.isIntersection()) {
    const props = checker.getPropertiesOfType(type).filter(p => !p.name.startsWith("__@"));
    const fields = props.map((p): [string, Values] => {
      const t = checker.getTypeOfSymbolAtLocation(p, node);
      return [p.name, valuesFor(t, checker, node, filter, depth + 1, opts)];
    });
    // `{ [key: string]: … }` has names nobody listed. "a" and "b" are the ones that text stands for too.
    for (const info of checker.getIndexInfosOfType(type)) if (info.keyType.flags & (F.String | F.Number)) for (const k of info.keyType.flags & F.String ? ["a", "b"] : ["0", "1"]) if (!fields.some(f => f[0] === k)) fields.push([k, valuesFor(info.type, checker, node, filter, depth + 1, opts)]);
    const name = type.aliasSymbol?.name ?? type.symbol?.name ?? "";
    return record(fields, v => (filter(name, v) ? v : invalid));
  }
  throw new NoValues(`it can't make a ${checker.typeToString(type)}`);
}

const spread = (parts: Values[]): { sampled?: true } => (parts.some(p => p.sampled) ? { sampled: true } : {});
function record(fields: [string, Values][], done: (v: Record<string, unknown>) => unknown): Values {
  const size = fields.reduce((n, [, v]) => times(n, v.size), 1);
  return { ...spread(fields.map(([, v]) => v)), size, at(i) {
    const out: Record<string, unknown> = {};
    for (const [k, v] of fields) {
      const x = v.at(i % v.size);
      if (x === invalid) return invalid;
      nameIt(x, k);
      i = Math.floor(i / v.size);
      if (x !== undefined) out[k] = x;
    }
    return done(out);
  } };
}
/** A stand-in function takes the name of the argument or field it fills. */
export function nameIt(v: unknown, name: string): void { if (typeof v === "function" && "stands" in v) Object.defineProperty(v, "name", { value: name }); }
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
