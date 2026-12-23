// Makes the one file that shadcn's command copies into a project. A project's own
// build checks every .ts file it finds, so what lands there is plain JavaScript,
// not minified, so that anyone can read what they're adding.
//   node packs/build.mjs            write it
//   node packs/build.mjs --check    fail when it's out of date
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import * as esbuild from "esbuild";
const at = p => fileURLToPath(new URL(p, import.meta.url));
const made = await esbuild.build({
  absWorkingDir: at("."), entryPoints: [at("shadcn/run.mjs")], bundle: true, write: false, format: "esm", platform: "node", target: "node22", charset: "utf8", legalComments: "none",
  external: ["esbuild", "jsdom", "ts-ast"],
  banner: { js: "/* eslint-disable */\n// @ts-nocheck\n// Built from packs/shadcn/run.mjs in github.com/Chibionos/AnTTScript. Apache License 2.0.\n// Change it there, not here." },
  plugins: [{ name: "in-a-project", setup(b) {
    // In a project there are no AnTTScript packages. All that a component's promises need of them is this.
    b.onLoad({ filter: /checker\/src\/paths\.ts$/ }, () => ({ loader: "js", contents: `
import { existsSync, mkdirSync, mkdtempSync } from "node:fs"
import { dirname, join, resolve } from "node:path"
import { fileURLToPath } from "node:url"
export function workFolder(file) { const at = join(dirname(resolve(file)), "run"); mkdirSync(at, { recursive: true }); return mkdtempSync(join(at, "r-")) }
export const recorderPath = join(dirname(fileURLToPath(import.meta.url)), "contract.mjs")` }));
    b.onResolve({ filter: /^ts-ast$/ }, () => ({ path: "ts-ast", external: true }));
  } }],
});
let code = made.outputFiles[0].text;
code = code.replace(/\n\/\/ (\.\.\/)*anttscript\/packages\//g, "\n// anttscript/packages/");
const file = at("shadcn/antt.mjs"), old = (() => { try { return readFileSync(file, "utf8"); } catch { return ""; } })();
if (process.argv.includes("--check")) { if (old !== code) { console.error("packs/shadcn/antt.mjs is out of date. Run: node packs/build.mjs"); process.exit(1); } }
else { writeFileSync(file, code); console.log(`packs/shadcn/antt.mjs, ${Math.round(code.length / 1024)} KB`); }
