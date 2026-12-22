// The guide says only what its examples do, and each new form catches what it
// should without refusing good code.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import ts from "ts-ast";
import { checkBehavior, parse, strip } from "../src/index.ts";
import { guide, nextReadme, wrong } from "../../../guide/build.ts";

/** Runs a piece of JavaScript as its own file, which every runtime can import. */
async function load(js: string): Promise<any> {
  mkdirSync(fixtures, { recursive: true });
  const dir = mkdtempSync(join(fixtures, "tmp-"));
  try { writeFileSync(join(dir, "it.mjs"), js); return await import(join(dir, "it.mjs")); } finally { rmSync(dir, { recursive: true }); }
}
const fixtures = join(import.meta.dirname, "fixtures");
const root = resolve(import.meta.dirname, "../../..");
test("every example in the guide does what the guide says", () => assert.deepEqual(wrong, []));
test("the guide and the README are up to date", () => {
  // Each JavaScript engine words its own JSON errors.
  const plain = (s: string) => s.replace(/SyntaxError: [^\n]*?(?=\.? Given)/g, "SyntaxError");
  assert.equal(plain(readFileSync(join(root, "GUIDE.md"), "utf8")), plain(guide));
  assert.equal(readFileSync(join(root, "README.md"), "utf8"), nextReadme);
});

async function given(text: string) {
  mkdirSync(fixtures, { recursive: true });
  const dir = mkdtempSync(join(fixtures, "tmp-"));
  try { const f = join(dir, "it.ts"); writeFileSync(f, text); return await checkBehavior(f); } finally { rmSync(dir, { recursive: true }); }
}
const says = (r: Awaited<ReturnType<typeof given>>) => [...r.problems.map(p => p.message), ...r.outcomes.map(o => `${o.status}${o.why ? `: ${o.why}` : ""}`)].join("\n");

const onceHead = `import { atMostOnce, once, take } from "anttscript";\nimport type { AtMostOnce, Once } from "anttscript";\ndeclare const c: () => boolean; declare const send: (n: number) => Promise<number>; declare const make: () => Once<number>;\n`;
const good: [string, string][] = [
  ["used on both sides of an if", `export function f(p: Once<number>): number { if (c()) return take(p); else return -take(p); }`],
  ["used after an early throw", `export function f(p: Once<number>): number { if (c()) throw new Error("no"); return take(p); }`],
  ["a nullable one, tested first", `export function f(p: Once<number> | null): number { if (p === null) return 0; return take(p); }`],
  ["a nullable one, tested by itself", `export function f(p: Once<number> | null): number { return p ? take(p) : 0; }`],
  ["made and used on each turn", `export function f(): number { let n = 0; for (let i = 0; i < 3; i++) { const p = make(); n += take(p); } return n; }`],
  ["passed on", `const g = (p: Once<number>): number => take(p); export function f(p: Once<number>): number { return g(p); }`],
  ["used in a loop that leaves straight after", `export function f(p: Once<number>): number { while (true) { if (c()) continue; return take(p); } }`],
  ["used in every case of a switch", `export function f(p: Once<number>, k: "a" | "b"): number { switch (k) { case "a": return take(p); case "b": { const n = take(p); return n + 1; } } }`],
  ["used in try, with a catch that doesn't touch it", `export async function f(p: Once<number>): Promise<number> { try { return await send(take(p)); } catch { return 0; } }`],
  ["used in finally", `export function f(p: Once<number>): void { try { c(); } finally { take(p); } }`],
  ["replaced after it was used", `export function f(): number { let p = make(); const a = take(p); p = make(); return a + take(p); }`],
  ["at most once, and never", `export function f(p: AtMostOnce<number>): number { return 0; }`],
];
for (const [name, code] of good) test(`once accepts a value ${name}`, async () => { const r = await given(onceHead + code); assert.ok(!/broken|once value/.test(says(r).replace(/each once value/g, "")), says(r)); assert.deepEqual(r.problems, []); assert.ok(r.outcomes.length); });
const bad: [string, string, RegExp][] = [
  ["used twice", `export function f(p: Once<number>): number { return take(p) + take(p); }`, /used already/],
  ["forgotten on one path", `export function f(p: Once<number>): number { if (c()) return 0; return take(p); }`, /never used/],
  ["used on one side only", `export function f(p: Once<number>): void { if (c()) take(p); }`, /every path/],
  ["used on each turn of a loop", `export function f(p: Once<number>): void { for (const x of [1, 2]) take(p); }`, /some paths/],
  ["used after a branch that used it", `export function f(p: Once<number>): number { if (c()) take(p); return take(p); }`, /some paths/],
  ["used again after a failure", `export async function f(p: Once<number>): Promise<number> { try { return await send(take(p)); } catch { return take(p); } }`, /used already/],
  ["caught by a handler", `export function f(p: Once<number>): () => number { return () => take(p); }`, /more than once/],
  ["hidden in an object", `export function f(p: Once<number>): object { return { p }; }`, /object or a list/],
  ["made and dropped", `export function f(): void { make(); }`, /drops it/],
  ["replaced too soon", `export function f(): number { let p = make(); p = make(); return take(p); }`, /replaced before/],
  ["left in a loop that breaks", `export function f(): void { while (true) { const p = make(); if (c()) break; take(p); } }`, /never used/],
  ["given away with ??", `export function f(p: Once<number> | null): number { const q = p ?? make(); take(q); return p ? take(p) : 0; }`, /used already|some paths/],
  ["at most once, twice", `export function f(p: AtMostOnce<number>): number { return take(p) + take(p); }`, /used already/],
];
for (const [name, code, want] of bad) test(`once refuses a value ${name}`, async () => { const r = await given(onceHead + code); assert.match(says(r), want); assert.ok(r.outcomes.some(o => o.status === "broken"), says(r)); });

const lendHead = `import { lend } from "anttscript";\ndeclare let kept: number[]; declare const later: (f: () => void) => void; const s = { list: [1, 2], n: 1 };\n`;
for (const [name, code, want] of [
  ["may return a plain value", `export const f = (): number => lend(s, d => { d.list.push(3); return d.list.length; });`, null],
  ["may return a copy", `export const f = (): number[] => lend(s, d => [...d.list]);`, null],
  ["may loop over what is inside", `export const f = (): number => lend(s, d => { let t = 0; d.list.forEach(x => { t += x; }); return t; });`, null],
  ["may not return a part", `export const f = (): number[] => lend(s, d => d.list);`, /returns what was only lent/],
  ["may not return it under another name", `export const f = (): number[] => lend(s, d => { const l = d.list; return l; });`, /returns what was only lent/],
  ["may not store a part", `export const f = (): void => lend(s, d => { kept = d.list; });`, /keeps what was only lent/],
  ["may not leave it with a timer", `export const f = (): void => lend(s, d => { later(() => { d.n = 2; }); });`, /after the loan is over/],
  ["may not wait", `export const f = (): Promise<void> => lend(s, async d => { d.n = 2; });`, /across an await/],
] as [string, string, RegExp | null][]) test(`a loan ${name}`, async () => { const r = await given(lendHead + code); if (want) assert.match(says(r), want); else { assert.deepEqual(r.problems, []); assert.deepEqual(r.outcomes.map(o => o.status), ["checked"], says(r)); } });

const fx = (allow: string, body: string, more = "") => `import { effects } from "anttscript";\n${more}\nexport function f(a: number, go: () => void): unknown { effects(${allow}); ${body} }`;
for (const [name, code, want] of [
  ["nothing at all", fx("{}", "return [1, 2].map(x => x + a);"), null],
  ["its own arguments", fx("{}", "go(); return new URL('https://example.com');"), null],
  ["a date it is given", fx("{}", "return new Date(a).getHours();"), null],
  ["what it names", fx(`{ now: ["network"], later: ["storage"] }`, "return [fetch('/a'), () => localStorage.clear()];"), null],
  ["the network", fx("{}", "return fetch('/a');"), /fetch while it runs/],
  ["the network, through a helper", fx("{}", "return help();", "function help() { return deeper(); } const deeper = () => fetch('/a');"), /fetch in deeper/],
  ["a random number in a callback that runs at once", fx("{}", "return [1].map(() => Math.random());"), /Math\.random while it runs/],
  ["storage later", fx(`{ now: ["storage"] }`, "return () => localStorage.clear();"), /localStorage later/],
  ["a helper handed over", fx("{}", "return { onClick: help };", "function help() { document.title = 'x'; }"), /document in help later/],
  ["a timer", fx("{}", "setTimeout(go, 1); return 0;"), /setTimeout while/],
  ["a call to itself", fx("{}", "return a > 0 ? f(a - 1, go) : 0;"), null],
] as [string, string, RegExp | null][]) test(`effects: ${want ? "refuses" : "allows"} ${name}`, async () => { const r = await given(code); if (want) assert.match(says(r), want); else assert.deepEqual([r.problems, r.outcomes.map(o => o.status)], [[], ["checked"]], says(r)); });

const x = (body: string, needs = "") => `import { ensures, exact, requires } from "anttscript";\nexport function f(a: number, list: readonly number[]): number { exact(); ${needs ? `requires(${needs});` : ""} ${body} }`;
const whole = "Number.isInteger(a) && 0 <= a && a < 100";
for (const [name, code, want] of [
  ["small whole numbers", x("return a * 2 + 1 - a % 3;", whole), null],
  ["dividing inside a round", x("return Math.round(a / 3);", whole), null],
  ["reading inside a list", x("return a < list.length ? list[a]! : 0;", whole), null],
  ["text joined with +", x("return `${a}`.length + ('x' + 'y').length;", whole), null],
  ["a compound update that overflows", x("let n = a; n *= 9007199254740991; return n;", whole), /too large/],
  ["a ++ that overflows", x("let n = a; n++; return n;"), /too large|fraction/],
  ["reading before a list", x("return list[a - 1]!;", whole), /reads item -1/],
  ["remainder by zero", x("return 5 % a;", whole), /divides by zero/],
  ["a shift that loses bits", x("return a << 31;", whole), /loses bits/],
  ["a shift by too much", x("return 1 << (a + 40);", whole), /32 bits/],
  ["a fraction", x("return a * 1.5;", whole), /fraction/],
  ["a cast", x("return a as unknown as number;", whole), /taken on trust/],
  ["a !", x("return list.find(n => n === a)!;", whole), /taken on trust/],
] as [string, string, RegExp | null][]) test(`exact: ${want ? "refuses" : "allows"} ${name}`, async () => { const r = await given(code); if (want) assert.match(says(r), want); else assert.deepEqual([r.problems, r.outcomes.map(o => o.status)], [[], ["checked"]], says(r)); });
test("exact keeps the value of x++", async () => {
  const r = await given(`import { ensures, exact, requires } from "anttscript";\nexport function f(a: number): number { exact(); requires(a === 2); ensures<number>({ right: r => r === 2 * 10 + 4 }); let n = a; const old = n++; const now = ++n; return old * 10 + now; }`);
  assert.deepEqual(r.outcomes.map(o => o.status), ["checked"], says(r));
});

test("a loop that never ends is reported, and doesn't hang the check", async () => assert.match(says(await given(`import { ensures } from "anttscript";\nexport function f(n: number): number { ensures<number>({ x: () => true }); while (n === n) {} return 1; }`)), /still going after/));
test("decreases works inside a labeled loop and two nested ones", async () => {
  const r = await given(`import { decreases, total } from "anttscript";\nexport function f(n: number): number { total(); let t = 0; outer: for (let i = 0; i < 3; i++) { decreases(3 - i); for (let j = 0; j < 3; j++) { decreases(3 - j); if (j === n) continue outer; t++; } } return t; }`);
  assert.deepEqual(r.outcomes.map(o => o.status), ["checked"], says(r));
});
test("throwsOnlyIf refuses an error at any other time", async () => assert.match(says(await given(`import { throwsOnlyIf } from "anttscript";\nexport function f(n: number): number { throwsOnlyIf(n < 0); if (n > 2) throw new Error("high"); return n; }`)), /threw Error: high/));
test("an unfinished rule is never a pass", async () => {
  const r = await given(`import { ensures, todo } from "anttscript";\nexport function f(n: number): number { ensures<number>({ later: todo }); return n; }`);
  assert.ok(r.outcomes.some(o => o.status === "not checked" && /isn't written yet/.test(o.why!)));
});
test("an async promise is about the value, not the Promise", async () => {
  const code = (v: string) => `import { ensures } from "anttscript";\nexport async function f(n: number): Promise<number> { ensures<number>({ up: r => r > n }); return Promise.resolve(${v}); }`;
  assert.equal((await given(code("n + 1"))).outcomes[0]!.status, "checked");
  assert.equal((await given(code("n"))).outcomes[0]!.status, "broken");
});
test("waiting on something else is reported as not checked", async () => {
  const r = await given(`import { ensures } from "anttscript";\nexport async function f(n: 1): Promise<number> { ensures<number>({ x: () => true }); await new Promise(() => {}); return n; }`);
  assert.equal(r.outcomes[0]!.status, "not checked"); assert.match(r.outcomes[0]!.why!, /still waiting/);
});

test("stripped examples hold no promises, and still parse where they were", () => {
  for (const dir of ["src", "unfinished"]) for (const f of readdirSync(join(root, "examples/constructs", dir))) {
    const before = readFileSync(join(root, "examples/constructs", dir, f), "utf8"), after = strip(f, before, { dropRequires: true });
    assert.equal(after.length, before.length, f);
    const js = ts.transpileModule(after, { reportDiagnostics: true, fileName: f, compilerOptions: { target: ts.ScriptTarget.ESNext, module: ts.ModuleKind.ESNext } });
    assert.deepEqual(js.diagnostics, [], f);
    const left = parse(f, js.outputText).statements.filter(ts.isImportDeclaration).map(s => s.getText());
    assert.ok(left.every(l => /^import \{\s*lend\s*\}/.test(l.replace(/[\s,]*\}/, " }"))), `${f}: ${left}`);
  }
});
test("take and once become the value itself", async () => {
  const js = ts.transpileModule(strip("p.ts", readFileSync(join(root, "examples/constructs/src/payment.ts"), "utf8")), { compilerOptions: { target: ts.ScriptTarget.ESNext, module: ts.ModuleKind.ESNext } }).outputText;
  const m = await load(js), sent: unknown[] = [];
  assert.equal(await m.pay(m.checkout(495), async (p: unknown) => { sent.push(p); return "ok"; }), "ok");
  assert.deepEqual(sent, [{ cents: 495 }]);
});
