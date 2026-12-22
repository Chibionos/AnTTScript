// Each built-in rule finds its bug, and stays quiet about code that only looks like it.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { main } from "../src/cli.ts";
import { checkRules, init, projectFiles, readConfig } from "../src/index.ts";
import { page, wrong } from "../../../guide/rules.ts";

test("each rule finds its own bug, and accepts the fix", () => assert.deepEqual(wrong, []));
test("RULES.md is up to date", () => assert.equal(readFileSync(join(import.meta.dirname, "../../../RULES.md"), "utf8"), page));

function given<T>(files: Record<string, string>, use: (dir: string) => T): T {
  const dir = mkdtempSync(join(tmpdir(), "antt-rules-"));
  try { for (const [name, text] of Object.entries(files)) { mkdirSync(dirname(join(dir, name)), { recursive: true }); writeFileSync(join(dir, name), text); } return use(dir); } finally { rmSync(dir, { recursive: true }); }
}
const found = (files: Record<string, string>) => given(files, dir => checkRules(Object.keys(files).map(f => join(dir, f)), { server: true }).findings.map(f => f.rule));
const quiet: [string, string][] = [
  ["a first touch, which can always be stopped", `export const onTouchStart = (e: TouchEvent) => e.preventDefault();`],
  ["React's own touch type outside markup", `import type { TouchEvent } from "react"; export const drag = (e: TouchEvent) => e.preventDefault();`],
  ["an id in either side of a choice", `export function A({ on }: { on: boolean }) { const id = "a"; return on ? <p id={id}>1</p> : <b id={id}>2</b>; }`],
  ["an id that only a component gets", `export function A() { const id = "a"; return <><Field id={id} /><input id={id} /></>; } const Field = (p: { id: string }) => <label htmlFor={p.id}>x</label>;`],
  ["a spread that may bring the name", `export const Radio = (p: object) => <input type="radio" {...p} />;`],
  ["a listener with a signal", `import { useEffect } from "react"; export function useA(go: () => void) { useEffect(() => { const c = new AbortController(); window.addEventListener("resize", go, { signal: c.signal }); return () => c.abort(); }, [go]); }`],
  ["a listener on something the effect made", `import { useEffect } from "react"; export function useA(go: () => void) { useEffect(() => { const i = new Image(); i.addEventListener("load", go); }, [go]); }`],
  ["a clean-up made by a helper", `import { useEffect } from "react"; declare const listen: (f: () => void) => () => void; export function useA(go: () => void) { useEffect(() => listen(go), [go]); }`],
  ["sorting a copy", `export function A({ rows }: { rows: number[] }) { const r = [...rows]; r.sort(); return <p>{r.join()}</p>; }`],
  ["a router's push", `declare function useState<T>(x: T): [T, (x: T) => void]; export function A({ router }: { router: { push(p: string): void } }) { return <a onClick={() => router.push("/")}>x</a>; }`],
  ["text that falls back with ||", `export function A({ name }: { name?: string }) { return <p>{name || 5}</p>; }`],
  ["the page's width behind a mounted check", `import { useState } from "react"; export function A() { const [mounted] = useState(false); return <p>{mounted ? window.innerWidth : 0}</p>; }`],
  ["the clock in a click", `export function A({ go }: { go: (n: number) => void }) { return <button type="button" onClick={() => go(Date.now())}>x</button>; }`],
  ["a setter called by an updater's caller", `import { useState } from "react"; export function A({ onX }: { onX: () => void }) { const [, setN] = useState(0); return <p onClick={() => { setN(n => n + 1); onX(); }}>x</p>; }`],
  ["a flag for what the browser can do", `import { useEffect, useRef } from "react"; export function useA() { const has = useRef(false); useEffect(() => { has.current = true; }, []); }`],
  ["a button that no form is around", `export const A = ({ go }: { go: () => void }) => <nav><button onClick={go}>x</button></nav>;`],
  ["the year in a footer", `export const A = () => <footer>{new Date().getFullYear()}</footer>;`],
  ["the time, handed to a component that may not draw it", `export const A = () => <Row made={{ at: new Date() }} />; const Row = (p: { made: { at: Date } }) => <p>x</p>;`],
  ["an effect that is meant to run once", `import { useEffect, useRef } from "react"; export function useA(go: () => void) { const started = useRef(false); useEffect(() => { if (started.current) return; started.current = true; go(); }, []); }`],
  ["the end of a wait, and its errors", `import { useEffect, useState } from "react"; export function useA(id: string, load: (id: string) => Promise<void>) { const [b, setB] = useState(true), [e, setE] = useState<unknown>(); useEffect(() => { const run = async () => { try { await load(id); } catch (x) { setE(x); } finally { setB(false); } }; void run(); }, [id]); return [b, e]; }`],
  ["work that is guarded to happen once", `import { useEffect, useRef } from "react"; export function useA(go: () => void) { const started = useRef(false); useEffect(() => { if (!started.current) { go(); started.current = true; } }, []); }`],
  ["pushing to a list it made from a prop", `export function A({ rows }: { rows: number[] }) { rows = rows.filter(r => r > 0); rows.push(1); return <p>{rows.join()}</p>; }`],
  ["a read of the page behind a check for the server", `declare const useIsSSR: () => boolean; import { useState } from "react"; export function A() { const isSSR = useIsSSR(); const [w] = useState(() => (isSSR ? 0 : window.innerWidth)); return <p>{w}</p>; }`],
  ["an answer that doesn't depend on what changed", `import { useEffect, useState } from "react"; declare const load: () => Promise<number>; export function useA(on: boolean) { const [m, setM] = useState<number>(); useEffect(() => { if (on && !m) load().then(setM); }, [on, m]); return m; }`],
];
for (const [name, code] of quiet) test(`says nothing about ${name}`, () => assert.deepEqual(found({ "a.tsx": code }), []));
test("a setter that gets the answer straight from then is a late reply too", () => assert.deepEqual(found({ "a.tsx": `import { useEffect, useState } from "react"; export function useA(q: string, find: (q: string) => Promise<string[]>) { const [r, setR] = useState<string[]>([]); useEffect(() => { find(q).then(setR); }, [q]); return r; }` }), ["late-reply"]));
test("asking about composing somewhere else in the file isn't asking in the handler", () => assert.deepEqual(found({ "a.tsx": `import { useState } from "react"; export const other = (e: InputEvent) => e.isComposing; export function A({ go }: { go: () => void }) { const [t, set] = useState(""); const down = (e: any) => { if (e.key === "Enter") go(); }; return <input value={t} onChange={e => set(e.target.value)} onKeyDown={down} />; }` }), ["enter-while-composing"]));
test("follows an id through a shared context", () => assert.deepEqual(found({ "a.tsx": `declare function useFieldContext(): { inputId: string };
export function Box() { const { inputId } = useFieldContext(); return <input id={inputId} />; }
export function Show() { const { inputId } = useFieldContext(); return <button type="button" id={inputId}>Show</button>; }` }), ["id-used-once"]));
test("follows a read of the browser through other files", () => assert.deepEqual(found({ "a.tsx": `import { isMac } from "./b.ts"; export function Key() { return <kbd>{isMac() ? "⌘" : "Ctrl"}</kbd>; }`, "b.ts": `export const isMac = () => typeof window !== "undefined" && window.navigator.platform === "Mac";` }), ["first-render-matches"]));
test("the rule about the first render stays off without a server", () => given({ "a.tsx": `export function A() { return <p>{window.innerWidth}</p>; }` }, dir => assert.deepEqual(checkRules([join(dir, "a.tsx")]).findings, [])));
test("a server for one app of a project says nothing about another", () => given({ "site/package.json": "{}", "site/a.tsx": `"use client";\nexport const A = () => <p>{window.innerWidth}</p>;`, "tool/package.json": "{}", "tool/a.tsx": `import { createRoot } from "react-dom/client"; const A = () => <p>{window.innerWidth}</p>; createRoot(document.body).render(<A />);` }, dir =>
  assert.deepEqual(checkRules([join(dir, "site/a.tsx"), join(dir, "tool/a.tsx")]).findings.map(f => f.file), [join(dir, "site/a.tsx")])));
test("Tailwind and other packages set variables too", () => assert.deepEqual(found({ "a.css": `@import "tailwindcss"; .a { width: var(--breakpoint-sm); color: var(--shiki-dark); top: var(--gone); }`, "b.ts": `import { codeToHtml } from "shiki"; export { codeToHtml };` }), ["css-variable-exists"]));
test("a stylesheet may set touch-action for the part that is dragged", () => {
  const drag = `export const Thumb = () => <div className="thumb" onPointerDown={e => e.currentTarget.setPointerCapture(e.pointerId)} onPointerMove={() => {}} />;`;
  assert.deepEqual(found({ "a.tsx": drag, "a.css": ".thumb { touch-action: none }" }), []);
  assert.deepEqual(found({ "a.tsx": drag, "a.css": ".other { touch-action: none } .thumb { touch-action: auto }" }), ["drag-by-touch"]);
});
test("a CSS variable may be set in another file, or by a script", () => assert.deepEqual(found({ "a.css": `.a { color: var(--ink); top: var(--y); left: var(--x, 0); width: var(--col-3); }`, "b.css": `:root { --ink: #000 }`, "c.tsx": "export const s = { '--y': 1, [`--col-${1}`]: 2 };" }), []));
test("a finding can be set aside, and only with a reason", () => given({ "a.tsx": `export const A = ({ l }: { l: string[] }) => <p>\n{/* antt-ignore zero-is-shown: never empty */}\n{l.length && "x"}</p>;`, "b.tsx": `export const B = ({ l }: { l: string[] }) => <p>\n{/* antt-ignore zero-is-shown */}\n{l.length && "x"}</p>;` }, dir => {
  const r = checkRules([join(dir, "a.tsx"), join(dir, "b.tsx")]);
  assert.deepEqual([r.findings.length, r.setAside.map(s => s.reason.replace(/\s*$/, ""))], [1, ["never empty"]]);
}));

const app = { "package.json": `{\n    "name": "app",\n    "dependencies": { "react": "^19.0.0", "typescript": "^5" }\n}`, "src/List.tsx": `export const List = ({ l }: { l: string[] }) => <p>{l.length && "some"}</p>;`, "src/List.test.tsx": `export const T = ({ l }: { l: string[] }) => <p>{l.length && "some"}</p>;`, "old/A.tsx": `export const A = ({ l }: { l: string[] }) => <p>{l.length && "some"}</p>;` };
const run = async (...a: string[]) => { const said: string[] = [], code = await main(a, s => said.push(s)); return { code, text: said.join("\n") }; };
const inside = async (files: Record<string, string>, use: (dir: string) => Promise<void>) => { const dir = mkdtempSync(join(tmpdir(), "antt-app-")); try { for (const [n, t] of Object.entries(files)) { mkdirSync(dirname(join(dir, n)), { recursive: true }); writeFileSync(join(dir, n), t); } await use(dir); } finally { rmSync(dir, { recursive: true }); } };
test("init adds itself once, keeps what was there, and only new findings fail", () => inside(app, async dir => {
  const dry = init(dir, { dryRun: true });
  assert.ok(dry.wrote.length >= 4); assert.throws(() => readFileSync(join(dir, "antt.config.json")));
  const first = init(dir), second = init(dir), pkg = readFileSync(join(dir, "package.json"), "utf8");
  assert.equal(first.report.findings.length, 2); assert.deepEqual(second.wrote, []);
  assert.match(pkg, /^\{\n {4}"name"/); assert.equal(JSON.parse(pkg).scripts.antt, "antt check"); assert.ok(!pkg.endsWith("\n"));
  assert.equal((await run("rules", dir)).code, 0);
  writeFileSync(join(dir, "src/New.tsx"), app["old/A.tsx"]);
  const now = await run("rules", dir);
  assert.equal(now.code, 1); assert.match(now.text, /New\.tsx:1/); assert.doesNotMatch(now.text, /List/);
  // The same bug a second time in a listed file is new too.
  writeFileSync(join(dir, "src/New.tsx"), ""); writeFileSync(join(dir, "src/List.tsx"), `${app["src/List.tsx"]}\n${app["src/List.tsx"].replace("List", "More")}`);
  assert.equal((await run("rules", dir)).code, 1);
}));
test("settings leave out folders and turn off rules, and mistakes in them are said", () => inside(app, async dir => {
  const set = (o: unknown) => writeFileSync(join(dir, "antt.config.json"), typeof o === "string" ? o : JSON.stringify(o)), files = () => { const { config, root } = readConfig(join(dir, "src")); return projectFiles(dir, config, root).map(f => f.slice(dir.length + 1)); };
  set({ exclude: ["old"] }); assert.deepEqual(files(), ["src/List.tsx"]);
  set({ exclude: ["**/*.tsx"] }); assert.deepEqual(files(), []);
  set({ off: { "zero-is-shown": "we use a lint rule" } }); assert.equal((await run("rules", dir)).code, 0); assert.match((await run("check", dir)).text, /we use a lint rule/);
  for (const [bad, why] of [["{", /isn't valid JSON/], [{ of: {} }, /doesn't know "of"/], [{ off: { nope: "x" } }, /no rule "nope"/], [{ off: { "zero-is-shown": "" } }, /say why/], [{ exclude: "old" }, /list of paths/]] as const) { set(bad); const r = await run("rules", dir); assert.equal(r.code, 2); assert.match(r.text, why); }
}));
test("only changed files count with --since", () => inside(app, async dir => {
  const git = (...a: string[]) => execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.com", ...a], { cwd: dir, stdio: "pipe" });
  git("init", "-q"); git("add", "."); git("commit", "-qm", "a");
  assert.equal((await run("rules", dir, "--since", "HEAD")).code, 0);
  writeFileSync(join(dir, "src/New.tsx"), app["old/A.tsx"]);
  assert.match((await run("rules", dir, "--since", "HEAD")).text, /New\.tsx[\s\S]*1 new/);
  const r = await run("rules", dir, "--since", "nope"); assert.equal(r.code, 2); assert.match(r.text, /doesn't know "nope"/);
}));
test("with nothing promised, the check doesn't claim that promises were kept", () => inside({ "package.json": "{}", "a.ts": "export const a = 1;" }, async dir => {
  const r = await run("check", dir); assert.equal(r.code, 0); assert.match(r.text, /Nothing is promised here yet/);
}));
