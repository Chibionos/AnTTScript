// A broken promise stops an ordinary Vite build, and shows at its line.
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { build, createServer } from "vite";
import { ESLint } from "eslint";
import { antt } from "../src/vite.ts";
import { marksFor } from "../src/eslint.ts";
import plugin from "../src/eslint.ts";
import { quickCheck } from "../src/index.ts";

const packages = resolve(import.meta.dirname, "../../../node_modules");
const half = (back: string) => `import { ensures, requires } from "anttscript";
export function half(n: number): number {
  requires(n >= 0);
  ensures<number>({ smaller: r => r <= n });
  return ${back};
}
`, list = (test: string) => `export const List = ({ l }: { l: string[] }) => <p>{${test} && "some"}</p>;\n`;
const files = (back: string, test: string) => ({ "package.json": "{}", "index.html": `<script type="module" src="/main.ts"></script>`, "main.ts": `import { half } from "./half.ts"; import { List } from "./List.tsx"; document.title = String(half(location.hash.length)) + List;`, "half.ts": half(back), "List.tsx": list(test) });
async function given<T>(what: Record<string, string>, use: (dir: string) => Promise<T>): Promise<T> {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), "antt-build-")));
  symlinkSync(packages, join(dir, "node_modules"));
  try { for (const [n, t] of Object.entries(what)) { mkdirSync(dirname(join(dir, n)), { recursive: true }); writeFileSync(join(dir, n), t); } return await use(dir); } finally { rmSync(dir, { recursive: true, force: true }); }
}
const vite = (root: string, options = {}) => build({ root, configFile: false, logLevel: "silent", plugins: [antt(options) as any], build: { minify: false } } as any);
const built = (dir: string) => readdirSync(join(dir, "dist/assets")).map(f => readFileSync(join(dir, "dist/assets", f), "utf8")).join("\n");

test("a broken promise and a rule finding stop the build, at their lines", () => given(files("n * 2", "l.length"), async dir => {
  await assert.rejects(vite(dir), (e: any) => {
    assert.match(e.message, /antt: 2 broken/); assert.match(e.message, /List\.tsx:1 .*zero-is-shown/); assert.match(e.message, /half\.ts:2 .*smaller/);
    return true;
  });
  assert.ok(!existsSync(join(dir, "dist")));
}));
process.env.NODE_ENV = "production";
test("a good project builds, and its promises are not in the result", () => given(files("n / 2", "l.length > 0"), async dir => {
  await vite(dir);
  const out = built(dir);
  writeFileSync(join(dir, "half.ts"), "export function half(n: number): number { return n / 2; }\n");
  await vite(dir);
  assert.equal(out, built(dir));
}));
test("reading no files is said, and isn't a silent pass", () => given({ ...files("n / 2", "l.length > 0"), "antt.config.json": `{ "exclude": ["*"] }` }, async dir => {
  const said: string[] = [];
  await build({ root: dir, configFile: false, customLogger: { info() {}, warn: (m: string) => said.push(m), warnOnce() {}, error() {}, clearScreen() {}, hasErrorLogged: () => false, hasWarned: false }, plugins: [antt() as any] });
  assert.match(said.join(), /read no files/);
}));
test("warnOnly builds anyway", () => given(files("n * 2", "l.length > 0"), async dir => { await vite(dir, { warnOnly: true }); assert.ok(existsSync(join(dir, "dist"))); }));
test("without the plugin the same broken project builds", () => given(files("n * 2", "l.length"), async dir => { await build({ root: dir, configFile: false, logLevel: "silent" }); assert.ok(existsSync(join(dir, "dist"))); }));
test("the dev server covers the page when an edit breaks something, and says when it's fixed", () => given(files("n / 2", "l.length > 0"), async dir => {
  const s = await createServer({ root: dir, configFile: false, logLevel: "silent", plugins: [antt() as any], server: { middlewareMode: true, ws: false } as any }), sent: any[] = [];
  const old = s.ws.send.bind(s.ws);
  (s.ws as any).send = (m: any) => { sent.push(m); return (old as any)(m); };
  const until = async (ok: () => boolean) => { for (let i = 0; i < 200 && !ok(); i++) await new Promise(r => setTimeout(r, 50)); assert.ok(ok(), JSON.stringify(sent)); };
  try {
    writeFileSync(join(dir, "half.ts"), half("n * 2")); s.watcher.emit("change", join(dir, "half.ts"));
    await until(() => sent.some(m => m.type === "error" && /half\.ts$/.test(m.err.loc.file) && m.err.loc.line === 2 && /> +2 \|/.test(m.err.frame)));
    writeFileSync(join(dir, "half.ts"), half("n / 2")); s.watcher.emit("change", join(dir, "half.ts"));
    await until(() => sent.at(-1).type === "update");
  } finally { await s.close(); }
}));
test("the editor reads unsaved text, and shows a broken promise only on the text that broke", () => given(files("n * 2", "l.length > 0"), async dir => {
  await quickCheck(dir);
  assert.deepEqual(marksFor(join(dir, "half.ts"), half("n * 2")).map(m => m.line), [2]);
  assert.deepEqual(marksFor(join(dir, "half.ts"), half("n / 2")), []);
  assert.deepEqual(marksFor(join(dir, "List.tsx"), "\n" + list("l.length")).map(m => [m.line, m.rule]), [[2, "zero-is-shown"]]);
}));
test("ESLint reports it, with any parser", () => given({ "package.json": "{}", "A.jsx": `export const A = ({ l }) => <p>{l.length && "x"}</p>;\nexport const B = ({ l }) => <p>{l.length > 0 && "x"}</p>;\n` }, async dir => {
  const [r] = await new ESLint({ cwd: dir, overrideConfigFile: true, overrideConfig: [{ files: ["**/*.jsx"], languageOptions: { parserOptions: { ecmaFeatures: { jsx: true } } } }, plugin.configs.recommended as any] }).lintFiles("A.jsx");
  assert.deepEqual(r!.messages.map(m => [m.line, m.ruleId]), [[1, "antt/check"]]);
}));
