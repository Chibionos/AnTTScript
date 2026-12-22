// A component is used in every short order of acts. Each built-in rule finds
// its bug, and a component without the bug passes.
import { test as anywhere } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { checkLife, lifeRules } from "../src/index.ts";
import type { LifeRule } from "anttscript";

/** jsdom doesn't start inside Bun, so there only the last test runs: that this is said, and isn't a pass. */
const inBun = !!process.versions.bun, test = (inBun ? () => {} : anywhere) as typeof anywhere;
const fixtures = join(import.meta.dirname, "fixtures"), examples = resolve(import.meta.dirname, "../../../examples/life");
async function given(view: string, life: string) {
  mkdirSync(fixtures, { recursive: true });
  const dir = mkdtempSync(join(fixtures, "life-"));
  try {
    writeFileSync(join(dir, "View.tsx"), `import * as React from "react"; import { createPortal } from "react-dom"; const { useEffect, useId, useRef, useState } = React; void createPortal; void useEffect; void useId; void useRef; void useState;\n${view}`);
    writeFileSync(join(dir, "View.contract.tsx"), `import { contract } from "anttscript"; import { View } from "./View.tsx"; export default contract(View as any, { life: ${life} });`);
    return await checkLife(join(dir, "View.contract.tsx"));
  } finally { rmSync(dir, { recursive: true }); }
}
const toggle = `{ starts: { one: { onFlip: () => {} } }, acts: { press: p => p.press("Go") } }`;
const cases: [LifeRule, string, string, string, string?][] = [
  ["ids", `const Box = ({ id }: { id: string }) => <input id={id} aria-label="Box" />; export function View() { const id = useId(), [on, set] = useState(false); return <><Box id={id} /><button type="button" onClick={() => set(!on)} id={on ? id : undefined}>Go</button></>; }`, "id={on ? id : undefined}", "data-on={on}"],
  ["references", `export function View() { const [on, set] = useState(false); return <><button type="button" aria-describedby="more" onClick={() => set(!on)}>Go</button>{!on && <p id="more">More</p>}</>; }`, `{!on && <p id="more">More</p>}`, `<p id="more">{on ? "" : "More"}</p>`],
  ["focus", `export function View() { const [on, set] = useState(true); return <div>{on && <button type="button" onClick={() => set(false)}>Go</button>}</div>; }`, `{on && <button type="button" onClick={() => set(false)}>Go</button>}`, `<button type="button" onClick={() => set(false)}>Go</button>{on && "on"}`],
  ["errors", `export function View() { const [n, set] = useState(1); if (n > 2) throw new Error("too many"); return <button type="button" onClick={() => set(n + 1)}>Go</button>; }`, "n > 2", "n > 20"],
  ["twice", `export function View({ onFlip }: { onFlip: (n: number) => void }) { const [n, set] = useState(0); return <button type="button" data-n={n} onClick={() => set(v => { onFlip(v + 1); return v + 1; })}>Go</button>; }`, "set(v => { onFlip(v + 1); return v + 1; })", "{ onFlip(n + 1); set(n + 1); }"],
  ["hidden", `export function View() { const first = useRef(true), [on, set] = useState(false), [seen, see] = useState(0); useEffect(() => { if (!first.current) see(n => n + 1); first.current = false; }, []); return <button type="button" data-seen={seen} onClick={() => set(!on)}>Go</button>; }`, "first.current = false; }", "first.current = false; return () => { first.current = true; }; }"],
  ["server", `export function View() { const [on, set] = useState(false); return <button type="button" onClick={() => set(!on)}>{typeof window === "undefined" ? "Go " : "Go"}</button>; }`, `typeof window === "undefined" ? "Go " : "Go"`, `on ? "Go" : "Go"`],
  ["leftovers", `export function View() { useEffect(() => { const f = () => {}; document.addEventListener("keydown", f, true); return () => document.removeEventListener("keydown", f); }, []); return <button type="button">Go</button>; }`, `removeEventListener("keydown", f)`, `removeEventListener("keydown", f, true)`],
];
for (const [rule, view, from, to] of cases) test(`life finds: ${rule}`, async () => {
  assert.ok(view.includes(from));
  const bad = await given(view, toggle), good = await given(view.replace(from, to), toggle);
  assert.ok(bad.find(r => r.promise === lifeRules[rule])?.status === "broken", JSON.stringify(bad, null, 1));
  assert.deepEqual(good.filter(r => r.status !== "checked"), []);
});
test("an interval that is left running is found, and time only passes when told", async () => {
  const view = `export function View() { const [n, set] = useState(0); useEffect(() => { const t = setInterval(() => set(x => x + 1), 1000); return () => { void t; }; }, []); return <output data-part="n">{n}</output>; }`, life = `{ starts: { one: {} }, acts: { wait: p => p.wait(2500) }, keeps: { counts: (page, acts) => page.text("n") === String(Math.floor(acts.length * 2.5)) } }`;
  assert.ok((await given(view, life)).some(r => r.status === "broken" && r.promise === lifeRules.leftovers));
  assert.deepEqual((await given(view.replace("void t", "clearInterval(t)"), life)).filter(r => r.status === "broken"), []);
});
test("a focused button that becomes disabled leaves a keyboard stuck", async () => {
  const view = `export function View() { const [n, set] = useState(0); return <button type="button" disabled={n > 0} onClick={() => set(n + 1)}>Go</button>; }`;
  assert.match((await given(view, toggle)).find(r => r.promise === lifeRules.focus)!.why!, /disabled/);
  assert.deepEqual((await given(view.replace("disabled=", "aria-disabled="), toggle)).filter(r => r.status !== "checked"), []);
});
test("a promise that fails with nobody waiting is a finding, and doesn't end the check", () => {
  // In a process of its own, since the test runner also listens for these.
  const run = (then: string) => {
    mkdirSync(fixtures, { recursive: true });
    const dir = mkdtempSync(join(fixtures, "life-"));
    try {
      writeFileSync(join(dir, "View.tsx"), `import { useState } from "react"; export function View({ load }: { load: () => Promise<number> }) { const [n, set] = useState(0); return <button type="button" data-n={n} onClick={() => { load().then(${then}); }}>Go</button>; }`);
      writeFileSync(join(dir, "View.contract.tsx"), `import { contract } from "anttscript"; import { View } from "./View.tsx"; export default contract(View, { life: { starts: { one: { load: () => Promise.reject(new Error("offline")) } }, acts: { press: p => p.press("Go") } } });`);
      const r = spawnSync(process.execPath, [resolve(import.meta.dirname, "../bin/antt.mjs"), "check", dir, "--out", join(dir, "out")], { encoding: "utf8" });
      return { code: r.status, text: r.stdout + r.stderr };
    } finally { rmSync(dir, { recursive: true }); }
  };
  const bad = run("set"), good = run("set, () => set(-1)");
  assert.equal(bad.code, 1); assert.match(bad.text, /after press: a promise failed and nothing handled it: offline/);
  assert.equal(good.code, 0, good.text);
});
test("the project's own short names for folders work, in a component and in a function", () => {
  mkdirSync(fixtures, { recursive: true });
  const dir = mkdtempSync(join(fixtures, "life-")), put = (n: string, t: string) => { mkdirSync(join(dir, n, ".."), { recursive: true }); writeFileSync(join(dir, n), t); };
  try {
    put("package.json", "{}"); put("tsconfig.json", `{ "compilerOptions": { "paths": { "@/*": ["./src/*"] } } }`); put("src/lib/inc.ts", "export const inc = (n: number) => n + 1;"); put("src/a.module.css", ".a {}");
    put("src/View.tsx", `import { useState } from "react"; import { inc } from "@/lib/inc"; import s from "./a.module.css"; export function View() { const [n, set] = useState(0); return <button type="button" className={s.a} data-part="b" onClick={() => set(inc(n))}>{n}</button>; }`);
    put("src/View.contract.ts", `import { contract } from "anttscript"; import { View } from "@/View"; export default contract(View, { life: { starts: { one: {} }, acts: { press: p => p.press("b") }, keeps: { counts: (page, acts) => page.text("b") === String(acts.length) } } });`);
    put("src/two.ts", `import { ensures } from "anttscript"; import { inc } from "@/lib/inc"; export function two(n: number): number { ensures<number>({ more: r => r > n }); return inc(inc(n)); }`);
    const r = spawnSync(process.execPath, [resolve(import.meta.dirname, "../bin/antt.mjs"), "check", join(dir, "src"), "--out", join(dir, "out")], { encoding: "utf8" });
    assert.equal(r.status, 0, r.stdout + r.stderr); assert.match(r.stdout, /10 promises kept/);
  } finally { rmSync(dir, { recursive: true }); }
});
test("many acts: every order of two is tried, and the report says how far it got", async () => {
  const view = `export function View() { const [n, set] = useState(0); return <button type="button" data-part="b" onClick={() => set(n + 1)}>{n}</button>; }`, acts = Array.from({ length: 14 }, (_, i) => `a${i}: p => p.press("b")`).join(", ");
  const r = (await given(view, `{ starts: { one: {} }, acts: { ${acts} }, keeps: { counts: (page, acts) => page.text("b") === String(acts.length) } }`)).find(x => x.promise === "counts")!;
  assert.equal(r.status, "checked"); assert.match(r.why!, /every order of 2 acts was tried, and \d+ of the 2,744 orders of 3/);
});
test("a page tells what is checked, disabled and listed, and every function in the props is watched", async () => {
  const view = `export function View({ find }: { find: (t: string) => string[] }) { const [t, set] = useState(""); return <><input aria-label="Text" value={t} onChange={e => set(e.target.value)} /><input type="checkbox" aria-label="Some" readOnly ref={e => { if (e) e.indeterminate = true; }} /><button type="button" aria-disabled="true">Go</button><ul>{find(t).map(x => <li key={x}>{x}</li>)}</ul></>; }`;
  const r = await given(view, `{ starts: { one: { find: (t: string) => [t + "1", t + "2"] } }, acts: { paste: p => p.paste("Text", "ab") }, keeps: { all: (page, acts) => page.checked("Some") === "mixed" && page.disabled("Go") && page.texts("[id=root] li").join() === (acts.length ? "ab1,ab2" : "1,2") || acts.length > 1 }, calls: { asked: log => log.every(c => c.name === "find") && log.length > 0 } }`);
  assert.deepEqual(r.filter(x => x.status !== "checked"), []);
});
test("a rule of its own is broken by the shortest run of acts", async () => {
  const r = await given(`export function View() { const [n, set] = useState(0); return <button type="button" data-part="b" onClick={() => set(n + 1)}>{n}</button>; }`, `{ starts: { one: {} }, acts: { press: p => p.press("b"), other: p => p.press("nothing here") }, keeps: { below2: page => Number(page.text("b")) < 2 }, except: { server: "never drawn there" } }`);
  assert.deepEqual(r.find(x => x.promise === "below2")!.acts, ["press", "press"]);
  assert.ok(!r.some(x => x.promise === lifeRules.server));
});
test("new props are an act too, and typing and keys reach the component", async () => {
  const r = await given(`export function View({ max, onSend }: { max: number; onSend: (t: string) => void }) { const [t, set] = useState(""); return <form onSubmit={e => { e.preventDefault(); onSend(t); }}><input aria-label="Text" value={t} onChange={e => set(e.target.value.slice(0, max))} /></form>; }`,
    `{ starts: { one: { max: 3, onSend: () => {} } }, acts: { type: p => p.type("Text", "hello"), send: p => { p.focus("Text"); p.key("Enter"); }, wider: { props: { max: 5 } } }, keeps: { cut: (page, acts) => acts.at(-1) !== "type" || page.value("Text") === (acts.includes("wider") ? "hello" : "hel") }, calls: { sendsText: log => log.every(c => ["", "hel", "hello"].includes(c.args[0])) } }`);
  assert.deepEqual(r.filter(x => x.status !== "checked"), []);
});
test("the example combobox passes, and its broken twin keeps an old highlight", async () => {
  assert.deepEqual((await checkLife(join(examples, "src/Combobox.contract.ts"))).filter(r => r.status !== "checked"), []);
  assert.deepEqual((await checkLife(join(examples, "broken/Combobox.contract.ts"))).filter(r => r.status === "broken").map(r => r.acts!.join()), ["down,escape,click"]);
});
test("LIFE.md is what the example gives", () => { execFileSync(process.execPath, [resolve(import.meta.dirname, "../../../guide/life.ts"), "--check"]); });
test("the page's globals are gone afterwards", () => { assert.equal(typeof (globalThis as any).document, "undefined"); assert.ok(setTimeout.toString().includes("native") || setTimeout.name === "setTimeout"); });

if (inBun) anywhere("in Bun, a component isn't checked, and that is said", async () => {
  const [r] = await checkLife(join(examples, "src/Combobox.contract.ts"));
  assert.equal(r!.status, "not checked"); assert.match(r!.why!, /doesn't start under Bun/);
});
