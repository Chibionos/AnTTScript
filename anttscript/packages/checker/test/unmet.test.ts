// A promise that held only because its case never came up must read as not checked.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { join, resolve } from "node:path";
import { checkBehavior, checkLife } from "../src/index.ts";
import { regionsOf } from "../src/cover.ts";
import { loads } from "../src/life.ts";
import { parse } from "../src/source.ts";

const fixtures = join(import.meta.dirname, "fixtures");
const within = async <T>(files: Record<string, string>, use: (dir: string) => Promise<T>): Promise<T> => {
  mkdirSync(fixtures, { recursive: true });
  const dir = mkdtempSync(join(fixtures, "unmet-"));
  try { for (const [n, t] of Object.entries(files)) { mkdirSync(join(dir, n, ".."), { recursive: true }); writeFileSync(join(dir, n), t); } return await use(dir); } finally { rmSync(dir, { recursive: true }); }
};
const head = `import { calls, claim, ensures, keeps, law, requires } from "anttscript";\n`;
const said = (code: string) => within({ "a.ts": head + code }, async dir => (await checkBehavior(join(dir, "a.ts"))).outcomes.map(o => ({ promise: o.promise, status: o.status, why: o.why ?? "" })));

// [what it is, a rule whose case never comes up, the same rule where it does]
const pairs: [string, string, string][] = [
  ["a guard with ||", `export function f(n: 0 | 1): number { ensures<number>({ rule: r => r !== 7 || n > 0 }); return n; }`, `export function f(n: 0 | 1): number { ensures<number>({ rule: r => r !== 1 || n > 0 }); return n; }`],
  ["an early return", `export function f(n: 0 | 1): number { ensures<number>({ rule: r => { if (r < 5) return true; return n > 0; } }); return n; }`, `export function f(n: 0 | 1): number { ensures<number>({ rule: r => { if (r < 1) return true; return n > 0; } }); return n; }`],
  ["a side of ?:", `export function f(n: 0 | 1): number { ensures<number>({ rule: r => (r === 7 ? n > 0 : r <= 1) }); return n; }`, `export function f(n: 0 | 1): number { ensures<number>({ rule: r => (r === 1 ? n > 0 : r <= 1) }); return n; }`],
  ["every over a list that is always empty", `export function f(n: 0 | 1): number[] { ensures<number[]>({ rule: r => r.every(x => x > 0) }); return n > 5 ? [1] : []; }`, `export function f(n: 0 | 1): number[] { ensures<number[]>({ rule: r => r.every(x => x > 0) }); return n > 0 ? [1] : []; }`],
  ["a law", `const f = (n: 0 | 1) => n; law("rule", (n: 0 | 1) => (f(n) as number) !== 7 || n > 0);`, `const f = (n: 0 | 1) => n; law("rule", (n: 0 | 1) => f(n) !== 1 || n > 0);`],
  ["what a type keeps", `type T = { readonly on: boolean; readonly at: 0 | 1 }; keeps<T>({ rule: t => (t.at as number) !== 7 || t.on }); export function f(n: 0 | 1): T { return { on: n === 1, at: n }; }`, `type T = { readonly on: boolean; readonly at: 0 | 1 }; keeps<T>({ rule: t => t.at !== 1 || t.on }); export function f(n: 0 | 1): T { return { on: n === 1, at: n }; }`],
  ["a claim", `export function f(n: 0 | 1): number { ensures<number>({ small: r => r < 2 }); if ((n as number) === 7) { claim("rule", n > 0); } return n; }`, `export function f(n: 0 | 1): number { ensures<number>({ small: r => r < 2 }); if (n === 1) { claim("rule", n > 0); } return n; }`],
];
for (const [what, bad, good] of pairs) test(`never came up: ${what}`, async () => {
  const b = await said(bad), g = await said(good), about = (l: typeof b) => l.filter(o => o.promise.includes("rule") || /claim|"rule"/.test(o.why));
  assert.ok(about(b).some(o => o.status === "not checked"), JSON.stringify(b)); assert.ok(!about(b).some(o => o.promise === "rule" && o.status === "checked"), JSON.stringify(b));
  assert.match(about(b).map(o => o.why).join(), /never came up/);
  assert.deepEqual(g.filter(o => o.status !== "checked"), []);
});
test("a rule that is broken stays broken, whatever part of it never ran", async () => {
  const r = await said(`export function f(n: 0 | 1): number { ensures<number>({ rule: r => r === 0 || (r === 7 && n > 0) }); return n; }`);
  assert.deepEqual(r.map(o => o.status), ["broken"]);
});
test("a part that only says yes or no needn't run", () => {
  const of = (rule: string) => regionsOf(parse("a.ts", `${head}export function f(n: number) { ensures<number>({ r: ${rule} }); return n; }`)).length;
  assert.equal(of("r => r > 0 || false"), 0); assert.equal(of("r => { if (r > 0) return true; return false; }"), 0); assert.equal(of("r => r > 0 || r < -1"), 1);
});
test("a word that the code compares with is tried", async () => {
  const good = await said(`export function f(s: string): string { ensures<string>({ rule: r => r !== "hit" || s === "popular" }); return s === "popular" ? "hit" : "miss"; }`);
  assert.deepEqual(good.map(o => o.status), ["checked"]);
});

// jsdom doesn't start inside Bun, and life.test.ts tests that this is said.
const onPage = (process.versions.bun ? () => {} : test) as typeof test;
const view = `import { contract } from "anttscript"; import { View } from "./View.tsx"; export default contract(View as any, { life: `;
const cli = (...a: string[]) => { const r = spawnSync(process.execPath, [resolve(import.meta.dirname, "../bin/antt.mjs"), "check", ...a], { encoding: "utf8" }); return { code: r.status, text: r.stdout + r.stderr }; };
onPage("one contract file can be named, with and without a browser", () => within({
  "View.tsx": `import { useState } from "react"; export function View() { const [n, set] = useState(0); return <button type="button" data-part="b" onClick={() => set(n + 1)}>{n}</button>; }`,
  "Good.contract.tsx": `${view}{ starts: { one: {} }, acts: { press: p => p.press("b") }, keeps: { counts: (page, acts) => page.text("b") === String(acts.length) } } });`,
  "Bad.contract.tsx": `${view}{ starts: { one: {} }, acts: { press: p => p.press("b") }, keeps: { stays: page => page.text("b") === "0" } } });`,
  "Never.contract.tsx": `${view}{ starts: { one: {} }, acts: { press: p => p.press("b") }, keeps: { menu: page => !page.has("menu") || page.focused("menu") } } });`,
}, async dir => {
  const out = ["--out", join(dir, "out")];
  for (const more of [[], ["--no-browser"]]) {
    const good = cli(join(dir, "Good.contract.tsx"), ...more, ...out), bad = cli(join(dir, "Bad.contract.tsx"), ...more, ...out);
    assert.equal(good.code, 0, good.text); assert.match(good.text, /9 promises kept/); assert.equal(bad.code, 1); assert.match(bad.text, /stays {2}broken/);
  }
  const never = cli(join(dir, "Never.contract.tsx"), ...out);
  assert.equal(never.code, 2); assert.match(never.text, /menu {2}not checked/); assert.match(never.text, /isn't a pass/);
}));

onPage("a Next.js component loads and is used, and what it asks of the router is a call", () => within({
  "View.tsx": `"use client"; import Link from "next/link"; import Image from "next/image"; import { Inter } from "next/font/google"; import { usePathname, useRouter, useSearchParams } from "next/navigation"; import { save } from "./actions"; import s from "./a.module.css";
const inter = Inter({ subsets: ["latin"] });
export function View() { const at = usePathname(), q = useSearchParams(), router = useRouter(); return <div className={inter.className + s.box}><Image src="/a.png" alt="A" width={1} height={1} /><Link href="/two?x=1">Two</Link><b data-part="at">{at}{q.get("x")}</b><button type="button" onClick={() => router.push("/three")}>Three</button><button type="button" onClick={() => { void save("hi"); }}>Save</button><i data-part="key">{process.env.NEXT_PUBLIC_NAME}</i></div>; }`,
  "actions.ts": `"use server"; import { db } from "a-database-that-is-not-installed"; export async function save(t: string) { return db.put(t); }`,
  "a.module.css": ".box {}", "package.json": "{}", ".env": "NEXT_PUBLIC_NAME=shop\nSECRET=hidden\n",
  "View.contract.tsx": `${view}{ starts: { one: {} }, acts: { two: p => p.press("Two"), three: p => p.press("Three"), save: p => p.press("Save") }, keeps: { goes: (page, acts) => page.text("at") === ({ two: "/two1", three: "/three" }[acts.filter(a => a !== "save").at(-1) ?? ""] ?? "/"), named: page => page.text("key") === "shop" },
    calls: { saves: log => log.filter(c => c.name === "save").every(c => c.args[0] === "hi"), asks: log => log.every(c => ["save", "router.push"].includes(c.name)) } } });`,
  "Bad.contract.tsx": `${view}{ starts: { one: {} }, acts: { three: p => p.press("Three") }, calls: { never: log => log.length === 0 } } });`,
}, async dir => {
  assert.deepEqual((await checkLife(join(dir, "View.contract.tsx"))).filter(r => r.status !== "checked"), []);
  const bad = (await checkLife(join(dir, "Bad.contract.tsx"))).find(r => r.promise === "never")!;
  assert.equal(bad.status, "broken"); assert.match(bad.why!, /router\.push\("\/three"\)/);
}));
onPage("what can't be loaded is not checked, and says what is missing", () => within({
  "View.tsx": `import { thing } from "a-package-that-is-not-here"; export function View() { return <p>{thing()}</p>; }`,
  "Fine.tsx": `export function View() { return <p>Hi</p>; }`,
  "View.contract.tsx": `${view}{ starts: { one: {} } } });`,
}, async dir => {
  const r = await checkLife(join(dir, "View.contract.tsx"));
  assert.deepEqual(r.map(x => x.status), ["not checked"]); assert.match(r[0]!.why!, /"a-package-that-is-not-here" can't be found/);
  assert.equal((await loads(join(dir, "View.tsx"))).ok, false); assert.equal((await loads(join(dir, "Fine.tsx"))).ok, true);
}));
