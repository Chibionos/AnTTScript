import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import ts from "ts-ast";
import { checkBehavior, rawStyles, parse, strip } from "../src/index.ts";

const shop = resolve(import.meta.dirname, "../../../examples/shop/src");
const run = (file: string, text: string) => ts.transpileModule(text, { compilerOptions: { target: ts.ScriptTarget.ESNext, module: ts.ModuleKind.ESNext }, fileName: file }).outputText;

test("a type with names nobody listed gets some", async () => {
  const row = `import { ensures } from "anttscript"; export type Row = { id: string } & { [column: string]: string | number | null };\nexport function sorted(rows: readonly Row[], by: "a" | "b"): Row[] { ensures<Row[]>({ emptyLast: r => r.every((x, i) => i === 0 || r[i - 1]![by] !== null || x[by] === null) }); return `;
  assert.equal((await given(`${row}[...rows].sort((x, y) => (x[by]! < y[by]! ? -1 : 1)); }`)).outcomes[0]!.status, "broken");
  assert.equal((await given(`${row}[...rows.filter(r => r[by] !== null), ...rows.filter(r => r[by] === null)]; }`)).outcomes[0]!.status, "checked");
});
test("text and tenths that small values don't stand for are tried, and never for a number that counts", async () => {
  const one = async (code: string) => (await given(`import { ensures, law } from "anttscript";\n${code}`)).outcomes[0]!.status;
  assert.equal(await one(`law("kept", (s: string) => "x".replace("x", s) === s);`), "broken");
  assert.equal(await one(`law("kept", (s: string) => "x".replace("x", () => s) === s);`), "checked");
  assert.equal(await one(`export function steps(max: number, step: number): number { ensures<number>({ whole: r => step === 0 || max === 0 || Math.abs(r * step - max) > 1e-9 || Number.isInteger(r) }); return max / step; }`), "broken");
  assert.equal(await one(`export function pick(list: readonly string[], index: number): string { ensures<string>({ real: r => index < 0 || index >= list.length || list.includes(r) }); return list[index] ?? ""; }`), "checked");
});

/** Writes a file, checks it and cleans up. */
async function given(text: string) {
  mkdirSync(join(import.meta.dirname, "fixtures"), { recursive: true });
  const dir = mkdtempSync(join(import.meta.dirname, "fixtures/tmp-"));
  try { const f = join(dir, "it.ts"); writeFileSync(f, text); return await checkBehavior(f); } finally { rmSync(dir, { recursive: true }); }
}

test("strip removes promises and keeps every line where it was", () => {
  const before = readFileSync(join(shop, "gallery.ts"), "utf8"), after = strip("gallery.ts", before);
  assert.equal(after.length, before.length);
  assert.equal(after.split("\n").length, before.split("\n").length);
  assert.ok(!/ensures|keeps/.test(after));
  assert.match(after, /requires\(0 <= i/);
  assert.ok(!/requires|anttscript/.test(strip("gallery.ts", before, { dropRequires: true })));
  assert.equal(after.indexOf("const photos"), before.indexOf("const photos"));
});
test("stripped code still runs the same", async () => {
  const js = run("gallery.ts", strip("gallery.ts", readFileSync(join(shop, "gallery.ts"), "utf8"), { dropRequires: true }));
  mkdirSync(join(import.meta.dirname, "fixtures"), { recursive: true });
  const dir = mkdtempSync(join(import.meta.dirname, "fixtures/tmp-")), at = join(dir, "it.mjs");
  writeFileSync(at, js);
  const m = await import(at).finally(() => rmSync(dir, { recursive: true })), p = [{ id: "a" }, { id: "b" }, { id: "c" }];
  assert.deepEqual(m.remove({ photos: p, selected: 1 }, 0), { photos: [p[1], p[2]], selected: 0 });
});
test("strip can't glue two lines together", () => {
  const out = strip("x.ts", `import { ensures } from "anttscript";\nfunction f(): number {\n  const a = 1\n  ensures<number>({ x: r => r > 0 })\n  ;[a].forEach(String)\n  return a\n}\nconsole.log(f())`);
  assert.doesNotThrow(() => new Function(run("x.ts", out).replace(/^export.*$/m, "")));
});

for (const f of ["gallery", "search", "order", "profile"]) {
  test(`keeps its promises: ${f}`, async () => {
    const r = await checkBehavior(join(shop, `${f}.ts`));
    assert.deepEqual(r.problems, []);
    assert.ok(r.outcomes.length > 0 && r.outcomes.every(o => o.status === "checked" && o.cases > 0), JSON.stringify(r.outcomes));
  });
  test(`catches the bug: ${f}`, async () => {
    const r = await checkBehavior(join(shop, `../broken/${f}.ts`));
    assert.deepEqual(r.problems, []);
    assert.ok(r.outcomes.length > 0 && r.outcomes.every(o => o.status === "broken" && o.example), JSON.stringify(r.outcomes));
  });
}
test("the host's own checkout steps keep their promises", async () => {
  const r = await checkBehavior(resolve(import.meta.dirname, "../../screen/src/checkout-state.ts"));
  assert.deepEqual(r.outcomes.map(o => [o.status, o.all]), [["checked", true], ["checked", true]]);
});
test("a double charge is found by replaying events", async () => {
  const text = readFileSync(resolve(import.meta.dirname, "../../screen/src/checkout-state.ts"), "utf8").replace(`s.kind === "paying" ? { kind: "paid", charges: s.charges + 1 } : s`, `({ kind: "paid", charges: s.charges + 1 })`);
  const r = await given(text), replay = r.outcomes.find(o => o.promise.includes("every run"))!;
  assert.equal(replay.status, "broken");
  assert.equal(replay.example!.events!.length, 2);
});

const head = `import { ensures, ghost, keeps, law, requires, reveal } from "anttscript";\n`;
test("a function that throws breaks its promise", async () => {
  const r = await given(`${head}export function first(a: readonly string[]): string { ensures<string>({ any: () => true }); return a[0]!.toUpperCase(); }`);
  assert.equal(r.outcomes[0]!.status, "broken"); assert.match(r.outcomes[0]!.why!, /threw TypeError/);
});
test("calling a function in a way it forbids is caught", async () => {
  const r = await given(`${head}function at(a: readonly string[], i: number): string { requires(i >= 0 && i < a.length); return a[i]!; }\nexport function last(a: readonly string[]): string { ensures<string>({ any: () => true }); return at(a, a.length - 1); }`);
  const last = r.outcomes.find(o => o.about === "last")!;
  assert.equal(last.status, "broken"); assert.match(last.why!, /at was called/);
});
test("changing the input is caught", async () => {
  const r = await given(`${head}export function add(a: string[]): string[] { ensures<string[]>({ longer: r => r.length > 0 }); a.push("x"); return a; }`);
  assert.equal(r.outcomes[0]!.status, "broken");
});
test("ghost values see the value from before", async () => {
  const code = (step: string) => `${head}export function tick(c: { n: number }): void {\n  const before = ghost(() => c.n);\n  ensures<void>({ oneMore: () => c.n === reveal(before) + 1 });\n  c.n += ${step};\n}`;
  assert.equal((await given(code("1"))).outcomes[0]!.status, "checked");
  assert.equal((await given(code("2"))).outcomes[0]!.status, "broken");
});
test("ensures is checked at every return, and not in inner functions", async () => {
  const r = await given(`${head}export function f(n: number): number { ensures<number>({ pos: r => r > 0 }); const g = () => { return -1; }; if (n === 3) return g(); return 1; }`);
  assert.equal(r.outcomes[0]!.status, "broken"); assert.deepEqual(r.outcomes[0]!.example!.input, [3]);
});
test("what it can't try is reported as not checked, never as a pass", async () => {
  const r = await given(`${head}export function f(g: unknown): number { ensures<number>({ x: () => true }); return g ? 1 : 0; }`);
  assert.equal(r.outcomes[0]!.status, "not checked");
  const none = await given(`${head}export function f(n: number): number { requires(n > 1000); ensures<number>({ x: () => false }); return n; }`);
  assert.equal(none.outcomes[0]!.status, "not checked");
});

const lints: [string, string, RegExp][] = [
  ["a typo in a promise", `export function f(g: { a: number }): { a: number } { ensures<{ a: number }>({ x: r => r.b > 0 }); return g; }`, /'b' does not exist/],
  ["the wrong result type", `export function f(n: number): number { ensures<string>({ x: r => r.length > 0 }); return n; }`, /doesn't match what f returns/],
  ["a promise that logs", `export function f(n: number): number { ensures<number>({ x: r => { console.log(r); return true; } }); return n; }`, /console\.log/],
  ["a promise that assigns", `let z = 0; export function f(n: number): number { ensures<number>({ x: r => (z = r) === r }); return n; }`, /changes something/],
  ["a promise that sorts its input", `export function f(n: number[]): number[] { ensures<number[]>({ x: r => r.sort().length > 0 }); return n; }`, /changes its input/],
  ["a reassigned parameter", `export function f(n: number): number { ensures<number>({ x: r => r === n }); n = 2; return n; }`, /reassigns n/],
  ["reading a ghost value in real code", `export function f(n: number): number { const g = ghost(() => n); return g; }`, /not assignable/],
];
for (const [name, code, want] of lints) test(`refuses ${name}`, async () => {
  const r = await given(head + code);
  assert.ok(r.problems.some(p => want.test(p.message)), JSON.stringify(r.problems));
});
test("a raw style beside token components is refused", () => {
  const bad = join(shop, "../broken/Checkout.tsx"), good = join(shop, "Checkout.tsx");
  assert.equal(rawStyles(parse(bad, readFileSync(bad, "utf8"))).length, 1);
  assert.equal(rawStyles(parse(good, readFileSync(good, "utf8"))).length, 0);
});
