// Packs each package, installs it into an empty project the way a person would,
// and uses it there. Runs once with npm and once with Bun, if Bun is here.
import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { pack } from "./pack.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), ".."), work = mkdtempSync(join(tmpdir(), "antt-try-"));
let failed = 0;
const say = (ok, what, more = "") => { console.log(`${ok ? "✓" : "✗"} ${what}`); if (!ok) { failed++; if (more) console.log(more.split("\n").slice(-25).join("\n")); } };
const run = (cwd, cmd, args) => { const r = spawnSync(cmd, args, { cwd, encoding: "utf8" }); return { code: r.status ?? 1, out: `${r.stdout ?? ""}${r.stderr ?? ""}${r.error ?? ""}` }; };
const has = cmd => run(work, cmd, ["--version"]).code === 0;

const made = pack(join(work, "packages")), names = Object.keys(made);
for (const [name, p] of Object.entries(made)) say(p.files.every(f => /^(dist|bin|skill)\/|^package\.json$|^README\.md$|^LICENSE$|^NOTICE$/.test(f)) && !p.files.some(f => /\/test\/|[^d]\.tsx?$|tsconfig/.test(f)), `${name} holds only what it should: ${p.files.length} files`);

const tools = [
  { name: "npm", add: ["npm", ["install", "--no-audit", "--no-fund"]], js: ["node", []], bin: ["npx", ["--no-install", "antt"]] },
  { name: "Bun", add: ["bun", ["install"]], js: ["bun", ["run"]], bin: ["bunx", ["--no-install", "antt"]], own: "bun" },
];
for (const t of tools) {
  if (t.own && !has(t.own)) { console.log(`– ${t.name} isn't here, so it wasn't tried`); continue; }
  const app = join(work, t.name);
  mkdirSync(join(app, "src"), { recursive: true }); mkdirSync(join(app, "broken"));
  const local = Object.fromEntries(names.map(n => [n, `file:${made[n].file}`]));
  writeFileSync(join(app, "package.json"), JSON.stringify({ name: "a-new-app", private: true, type: "module", dependencies: { anttscript: local.anttscript, "anttscript-screen": local["anttscript-screen"] }, devDependencies: { "anttscript-checker": local["anttscript-checker"], typescript: "^7.1.2" }, overrides: { anttscript: local.anttscript } }));
  const got = run(app, t.add[0], t.add[1]);
  say(got.code === 0, `${t.name} installs all three into an empty project`, got.out);
  if (got.code) continue;

  for (const [from, to] of [["src/payment.ts", "src/payment.ts"], ["src/split-bill.ts", "src/split-bill.ts"], ["src/autosave.ts", "src/autosave.ts"], ["broken/payment.ts", "broken/payment.ts"], ["broken/split-bill.ts", "broken/split-bill.ts"]]) cpSync(join(root, "examples/constructs", from), join(app, to));
  writeFileSync(join(app, "tsconfig.json"), JSON.stringify({ compilerOptions: { strict: true, noEmit: true, module: "ESNext", moduleResolution: "Bundler", target: "ES2023", lib: ["ES2023", "DOM", "ESNext.Disposable"], types: [], jsx: "react-jsx", exactOptionalPropertyTypes: true }, include: ["src", "use.ts"] }));
  writeFileSync(join(app, "use.ts"), `import { ensures, once, requires, take, type Once } from "anttscript";
import { check, goodScreen, oneRowScreen, sampleOrder } from "anttscript-screen";
export function half(n: number): number { requires(n >= 0); ensures<number>({ smaller: r => r <= n }); return n / 2; }
const p: Once<number> = once(8);
const ok: boolean = check(goodScreen, sampleOrder).ok, bad: boolean = check(oneRowScreen, sampleOrder).ok;
globalThis.result = JSON.stringify({ half: half(take(p)), ok, bad });
`);
  const types = run(app, join(app, "node_modules/.bin/tsc"), ["-p", "."]);
  // The one error is the global above, so a silent failure to find types would show.
  say(/globalThis/.test(types.out) && types.out.trim().split("\n").filter(l => /error TS/.test(l)).length === 1, `${t.name}: the type files work in a strict project`, types.out);
  writeFileSync(join(app, "use.mjs"), `import { ensures, once, requires, take } from "anttscript";
import { check, goodScreen, oneRowScreen, sampleOrder } from "anttscript-screen";
function half(n) { requires(n >= 0); ensures({ smaller: r => r <= n }); return n / 2; }
console.log(JSON.stringify({ half: half(take(once(8))), good: check(goodScreen, sampleOrder).ok, oneRow: check(oneRowScreen, sampleOrder).ok }));
`);
  const used = run(app, t.js[0], [...t.js[1], "use.mjs"]);
  say(used.out.trim() === '{"half":4,"good":true,"oneRow":false}', `${t.name}: importing and using both libraries works, with no React installed`, used.out);
  const good = run(app, t.bin[0], [...t.bin[1], "check", "src"]), bad = run(app, t.bin[0], [...t.bin[1], "check", "broken"]);
  say(good.code === 0 && /Every promise was kept/.test(good.out), `${t.name}: antt check passes the good files`, good.out);
  say(bad.code === 1 && /used already/.test(bad.out) && /given so far/.test(bad.out), `${t.name}: antt check finds both bugs`, bad.out);
  const strip = run(app, t.bin[0], [...t.bin[1], "strip", "src/split-bill.ts", "--drop-requires"]);
  say(strip.code === 0 && !/anttscript|ensures|claim/.test(strip.out), `${t.name}: antt strip leaves plain TypeScript`, strip.out);
  const start = run(app, t.bin[0], [...t.bin[1], "init"]), again = run(app, t.bin[0], [...t.bin[1], "init"]);
  say(start.code === 0 && existsSync(join(app, ".claude/skills/anttscript/SKILL.md")) && !/^wrote/m.test(again.out), `${t.name}: antt init sets a project up once`, start.out + again.out);
  // The component rules and `life` use the project's own React.
  const react = run(app, t.add[0], [t.name === "Bun" ? "add" : "install", ...(t.name === "Bun" ? ["-d"] : ["--save-dev", "--no-audit", "--no-fund"]), "react@19", "react-dom@19", "jsdom@29", "@types/react@19"]);
  say(react.code === 0, `${t.name}: React and jsdom can be added beside it`, react.out);
  for (const side of ["src", "broken"]) cpSync(join(root, "examples/life", side), join(app, "life", side), { recursive: true });
  const kept = run(app, t.bin[0], [...t.bin[1], "check", "life/src"]), lost = run(app, t.bin[0], [...t.bin[1], "check", "life/broken"]);
  say(kept.code === 0 && lost.code === 1 && /after down, escape, click/.test(lost.out), `${t.name}: a component is used in every order, and the broken one is found`, kept.out + lost.out);
  if (t.own) {
    const bun = run(app, "bun", ["--bun", "node_modules/anttscript-checker/bin/antt.mjs", "check", "broken"]);
    say(bun.code === 1 && /used already/.test(bun.out) && /given so far/.test(bun.out), "Bun runs the checker itself, with no Node", bun.out);
  }
}
// A production bundle should hold none of the promises.
const esbuild = await import("esbuild"), app = join(work, "npm");
const out = (await esbuild.build({ entryPoints: [join(app, "src/split-bill.ts")], bundle: true, minify: true, format: "esm", write: false, treeShaking: true })).outputFiles[0].text;
say(!/addsUp|nothing is lost|given so far/.test(out), `a production bundle drops the promises: ${out.length} bytes`, out);

for (const [react, jsdom] of [["18", "26"], ["19", "26"], ["19", "31"]]) {
  const at = join(work, `react-${react}-jsdom-${jsdom}`), base = JSON.parse(readFileSync(join(work, "npm/package.json"), "utf8"));
  mkdirSync(at); cpSync(join(root, "examples/life"), join(at, "life"), { recursive: true }); rmSync(join(at, "life/package.json"));
  writeFileSync(join(at, "package.json"), JSON.stringify({ ...base, devDependencies: { ...base.devDependencies, react, "react-dom": react, jsdom, "@types/react": react } }));
  const got = run(at, "npm", ["install", "--no-audit", "--no-fund"]), kept = run(at, "npx", ["--no-install", "antt", "check", "life/src"]), lost = run(at, "npx", ["--no-install", "antt", "check", "life/broken"]);
  say(got.code === 0 && kept.code === 0 && lost.code === 1 && lost.out.match(/^✗/gm)?.length === 1, `React ${react} with jsdom ${jsdom}: the good component passes, and the broken one gives its one bug`, got.out + kept.out + lost.out);
}

rmSync(work, { recursive: true, force: true });
for (const p of ["anttscript", "checker", "screen"]) rmSync(join(root, "packages", p, "dist-package"), { recursive: true, force: true });
if (failed) { console.log(`\n${failed} failed`); process.exitCode = 1; }
