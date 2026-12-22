// The prover is only as good as its picture of JavaScript. So each piece of that
// picture is compared with real runs. Two test files split them, to run side by side.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import ts from "ts-ast";
import { positions, program, valuesFor } from "anttscript-checker";
import { Machine } from "../src/functions/evaluate.ts";
import { and, not, pick, same, T, whole } from "../src/functions/terms.ts";
import type { Sym } from "../src/functions/terms.ts";
import { solver } from "../src/functions/z3.ts";

const dir = join(import.meta.dirname, "fixtures", String(process.pid));
before(() => mkdirSync(dir, { recursive: true }));
after(async () => { rmSync(dir, { recursive: true, force: true }); (await solver()).stop(); });

/** One line for each thing the prover knows how to do. */
const pieces: [string, string][] = [
  ["remainder of negative numbers", `(a: number, b: 3 | -2) => a % b`],
  ["rounding down", `(a: number, b: 2 | 3 | -2) => Math.floor(a / b)`],
  ["rounding up", `(a: number, b: 2 | 3 | -2) => Math.ceil(a / b)`],
  ["rounding to the nearest", `(a: number, b: 2 | 3 | -2) => Math.round(a / b)`],
  ["cutting off", `(a: number, b: 2 | 3 | -2) => Math.trunc(a / b)`],
  ["min, max, abs and minus", `(a: number, b: number) => Math.min(a, b) * 7 - Math.max(a, 1, b) + Math.abs(-a)`],
  ["comparisons", `(a: number, b: number) => (a < b ? 1 : 0) + (a <= b ? 2 : 0) + (a > b ? 4 : 0) + (a >= b ? 8 : 0) + (a !== b ? 16 : 0)`],
  ["and, or and ??", `(a: number, b: number | null, c: boolean) => (b ?? a) + (c && a > 1 ? 10 : 0) + ((b || 5) === 5 ? 100 : 0)`],
  ["what counts as true", `(a: number, b: string, c: string | null | undefined) => (a ? 1 : 0) + (b ? 2 : 0) + (c ? 4 : 0) + (!c ? 8 : 0)`],
  ["typeof", `(a: string | number | null) => typeof a === "string" ? 1 : typeof a === "number" ? 2 : typeof a === "object" ? 3 : 4`],
  ["text length and equality", `(a: string, b: string) => a.length * 10 + (a === b ? 1 : 0) + (a === "b" ? 2 : 0)`],
  ["reading a list", `(a: number[], i: number) => a[i] ?? -99`],
  ["at, from both ends", `(a: number[], i: number) => a.at(i) ?? -99`],
  ["slice, with any two numbers", `(a: number[], i: number, j: number) => a.slice(i, j)`],
  ["toSpliced, with any two numbers", `(a: number[], i: number, j: number) => a.toSpliced(i, j, 7, 8)`],
  ["toSpliced, to the end", `(a: number[], i: number) => a.toSpliced(i)`],
  ["spread", `(a: number[], b: number[]) => [...a, 5, ...b]`],
  ["reverse and concat", `(a: number[], b: number[]) => a.toReversed().concat(b)`],
  ["with", `(a: number[]) => a.length > 1 ? a.with(-1, 9).with(0, 8) : a`],
  ["map with a position", `(a: number[]) => a.map((x, i) => x * 2 + i)`],
  ["filter", `(a: number[]) => a.filter(x => x > 1)`],
  ["filter with a position", `(a: number[]) => a.filter((x, i) => i !== 1)`],
  ["find, findIndex and indexOf", `(a: number[], n: number) => (a.find(x => x > n) ?? -9) * 100 + a.findIndex(x => x === n) * 10 + a.indexOf(n)`],
  ["every, some and includes", `(a: number[], n: number) => (a.every(x => x < 3) ? 1 : 0) + (a.some(x => x === n) ? 2 : 0) + (a.includes(n) ? 4 : 0)`],
  ["toSorted", `(a: number[]) => a.toSorted((x, y) => y - x)`],
  ["objects, spread and taken apart", `(o: { a: number; b: { c: number } }) => { const { a, b: { c } } = o; return { ...o, a: a + 1, d: c }; }`],
  ["a missing field", `(o: { a?: number; b: number }) => (o.a ?? 4) + o.b`],
  ["optional chaining", `(o: { a: { b: number } | null }) => o.a?.b ?? 3`],
  ["the same object, or one that only looks like it", `(a: { n: number }[]) => { const o = { n: 1 }, p = o; return (a[0] === a[0] ? 1 : 0) + (a[0] === o ? 2 : 0) + (p === o ? 4 : 0); }`],
  ["if, else and early returns", `(a: number, b: number) => { if (a > b) { if (b === 0) return 1; } else if (a === b) return 2; else return 3; return 4; }`],
  ["switch, falling through", `(a: number) => { let n = 0; switch (a) { case 0: n += 1; case 1: n += 10; break; case 2: return 5; default: n = 7; } return n; }`],
  ["a union of objects", `(m: { k: "x"; n: number } | { k: "y"; s: string }) => { switch (m.k) { case "x": return m.n; case "y": return m.s.length + 50; } }`],
  ["changing a variable", `(a: number) => { let n = a; n++; n *= 3; n -= 1; if (n > 5) n = 5; return n; }`],
  ["pushing to its own list", `(a: number[], n: number) => { const out: number[] = []; out.push(n); if (n > 1) out.push(1, 2); out.push(a.length); return out; }`],
  ["calling another function, with its own early return", `(a: number, b: number) => { const f = (x: number) => { if (x > 1) return 1; return x; }; return f(a) * 10 + f(b); }`],
  ["a callback that uses what is around it", `(a: number[], n: number) => { const more = n + 1; return a.map(x => x + more).filter(x => x !== n); }`],
];
const concrete = (m: Machine, v: any): Sym => v === null ? { k: "null" } : v === undefined ? { k: "undef" } : typeof v === "number" ? { k: "num", t: whole(v) } : typeof v === "string" ? { k: "str", t: m.literal(v) } : typeof v === "boolean" ? { k: "bool", t: v ? T : "false" }
  : Array.isArray(v) ? { k: "arr", id: { made: -1, many: true }, len: whole(v.length), at: i => { let out: Sym = { k: "undef" }; for (let j = v.length - 1; j >= 0; j--) out = pickAt(i, j, concrete(m, v[j]), out, j === v.length - 1); return out; } }
  : { k: "obj", id: { made: -1, many: true }, keys: Object.keys(v), get: k => concrete(m, v[k]) };
const pickAt = (i: string, j: number, a: Sym, b: Sym, last: boolean): Sym => (last ? a : pick(same(i, whole(j)), a, b));

export function compare(half: 0 | 1): void {
for (const [n, [name, code]] of pieces.entries()) if (n % 2 === half) test(`agrees with JavaScript on ${name}`, async () => {
  const file = join(dir, `p${n}.ts`);
  writeFileSync(file, `export const f = ${code};\n`);
  const prog = program([file]), checker = prog.getTypeChecker(), sf = prog.getSourceFile(file)!, arrow = (sf.statements[0] as ts.VariableStatement).declarationList.declarations[0]!.initializer as ts.ArrowFunction;
  assert.deepEqual([...prog.getSemanticDiagnostics(sf)].map(d => ts.flattenDiagnosticMessageText(d.messageText, " ")), []);
  const { f } = await import(file) as { f: (...a: unknown[]) => unknown }, { ask } = await solver();
  const kinds = arrow.parameters.map(p => valuesFor(checker.getTypeAtLocation(p), checker, p, () => true)), total = kinds.reduce((k, v) => k * v.size, 1);
  let ran = 0;
  for (const at of positions(total, 24)) {
    let i = at;
    const args = kinds.map(k => { const v = k.at(i % k.size); i = Math.floor(i / k.size); return v; });
    const m = new Machine(checker), st = { env: new Map(), pc: [] as string[] }, given = arrow.parameters.map((p, k) => m.unknown(checker.getTypeAtLocation(p), `in_${k}`));
    const result = m.call({ k: "fn", node: arrow, env: new Map(), name: "f" }, given, st, arrow);
    const real = f(...structuredClone(args)), fits = and(...given.map((g, k) => m.alike(g, concrete(m, args[k]), st))), agrees = m.alike(result, concrete(m, real), st), known = m.preamble();
    assert.notEqual(await ask(`${known}\n(assert ${fits})`), "unsat", `it says ${JSON.stringify(args)} can't be given`);
    assert.equal(await ask(`${known}\n(assert ${fits})\n(assert ${not(agrees)})`), "unsat", `on ${JSON.stringify(args)}, JavaScript gives ${JSON.stringify(real)}`);
    ran++;
  }
  assert.ok(ran >= Math.min(total, 5));
});
}
