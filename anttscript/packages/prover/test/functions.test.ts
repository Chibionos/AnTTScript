// Broken code must never be proved, and good code should be.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { checkBehavior, program } from "anttscript-checker";
import { solver } from "../src/functions/z3.ts";
import { proveFile } from "../src/index.ts";

const dir = join(import.meta.dirname, "fixtures", String(process.pid));
before(() => mkdirSync(dir, { recursive: true }));
after(async () => { rmSync(dir, { recursive: true, force: true }); (await solver()).stop(); });

const root = resolve(import.meta.dirname, "../../../examples");
for (const app of ["shop", "constructs"]) test(`never proves a promise that the checker saw broken: ${app}`, async () => {
  const files = readdirSync(join(root, app, "broken")).filter(f => f.endsWith(".ts") && !f.includes("contract")).map(f => join(root, app, "broken", f)), prog = program(files);
  let held = 0;
  for (const f of files) {
    const checked = await checkBehavior(f, prog);
    for (const p of await proveFile(f, prog)) {
      if (p.status !== "proved") { held++; continue; }
      const bad = checked.outcomes.find(o => o.status === "broken" && o.about === p.about && o.promise.includes(p.promise));
      // One line of the checker can cover several promises. The one it broke is named in its reason.
      assert.ok(!bad || !bad.why!.includes(p.promise), `${f}: ${p.about} ${p.promise} is proved, and it is false`);
      assert.equal(checked.problems.length, 0, f);
    }
  }
  assert.ok(held > 3);
});
const head = `import { claim, decreases, ensures, exact, keeps, law, requires, total } from "anttscript";\n`;
let k = 0;
const prove = async (code: string) => { const f = join(dir, `q${k++}.ts`); writeFileSync(f, head + code); return proveFile(f); };
const wrong: [string, string][] = [
  ["something true only for small lists", `export function f(a: readonly number[]): number { ensures<number>({ x: r => r < 4 }); return a.length; }`],
  ["a sum that can overflow", `export function f(a: number): number { exact(); requires(Number.isSafeInteger(a)); ensures<number>({ x: r => r > a }); return a + 1; }`],
  ["exact arithmetic on numbers that may be fractions", `export function f(a: number): number { exact(); requires(0 <= a && a < 10); ensures<number>({ x: r => r >= 0 }); return a + 1; }`],
  ["a promise that nothing can test", `export function f(a: number): number { requires(a > 1 && a < 1); ensures<number>({ x: () => false }); return a; }`],
  ["a claim that the loop doesn't keep", `export function f(n: number): number { requires(0 <= n); ensures<number>({ x: r => r === 0 }); let t = 0; for (let i = 0; i < n; i++) { claim("still 0", t === 0); t += i; } return t; }`],
  ["a loop with no claims", `export function f(n: number): number { ensures<number>({ x: r => r >= 0 }); let t = 0; for (let i = 0; i < n; i++) t += i; return t; }`],
  ["a loop that may not end", `export function f(n: number): number { total(); requires(0 <= n); let i = 0; while (i < n) { decreases(n); i += 1; } return i; }`],
  ["a value that may be null", `export function f(a: { n: number } | null): number { ensures<number>({ x: () => true }); return a!.n; }`],
  ["a sort whose comparison isn't an order", `export function f(a: number[]): number[] { ensures<number[]>({ x: r => r.length === a.length }); return a.toSorted((x, y) => (x > y ? 1 : -1)); }`],
  ["a call that breaks a requires", `function g(n: number): number { requires(n > 0); return n; } export function f(n: number): number { ensures<number>({ x: r => r === n }); return g(n); }`],
  ["a push to a list that has another name", `export function f(n: number): number[] { ensures<number[]>({ x: r => r.length === 0 }); const a: number[] = []; const b = a; b.push(n); return a; }`],
  ["a throw", `export function f(n: number): number { ensures<number>({ x: r => r >= 0 }); if (n < 0) throw new Error(); return n; }`],
];
for (const [name, code] of wrong) test(`doesn't prove ${name}`, async () => { const r = (await prove(code)).filter(p => p.about === "f"); assert.ok(r.length > 0 && r.every(p => p.status === "not proved" && p.why), JSON.stringify(r)); });
const right: [string, string][] = [
  ["a claim that every turn keeps", `export function f(n: number): number { total(); requires(0 <= n); ensures<number>({ x: r => r === n }); let t = 0; for (let i = 0; i < n; i++) { claim("in step", t === i && i <= n); decreases(n - i); t += 1; } return t; }`],
  ["a loop over a list", `export function f(a: readonly number[]): number { ensures<number>({ x: r => r >= 0 }); let t = 0; for (const x of a) { claim("never below 0", t >= 0); if (x > 0) t += x; } return t; }`],
  ["what filter keeps and drops", `export function f(a: readonly { id: string }[], id: string): readonly { id: string }[] { ensures<readonly { id: string }[]>({ gone: r => r.every(x => x.id !== id), othersStay: r => a.every(x => x.id === id || r.includes(x)), nothingNew: r => r.every(x => a.includes(x)) }); return a.filter(x => x.id !== id); }`],
  ["a law about any two numbers", `law("order doesn't matter", (a: number, b: number) => Math.max(a, b) === Math.max(b, a));`],
];
for (const [name, code] of right) test(`proves ${name}`, async () => { const r = await prove(code); assert.ok(r.length > 0 && r.every(p => p.status === "proved"), JSON.stringify(r)); });
