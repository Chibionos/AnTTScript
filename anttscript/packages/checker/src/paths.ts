// Where the other packages' files are, in this repo and once installed.
import { existsSync, mkdirSync, mkdtempSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
export const here = dirname(fileURLToPath(import.meta.url));
/** This runs from TypeScript here and from JavaScript once packed. */
const ext = import.meta.url.endsWith(".ts") ? ".ts" : ".js";
export const recorderPath = require.resolve("anttscript/recorder");
export const typesPath = require.resolve("anttscript").replace(/\.js$/, ".d.ts");
export const cssPath = require.resolve("anttscript/antt.css");
export const browserFile = (name: "frame" | "sweep" | "drawn" | "next"): string => resolve(here, "../browser", name + ext);
export const quickWorker = resolve(here, "quick-worker" + ext);
export const fontFile = (weight: number): string => require.resolve(`@fontsource/inter/files/inter-latin-${weight}-normal.woff2`);
/** A folder for files that have to sit inside the project, so that its own packages are found. `.gitignore` lists it. */
export function workFolder(file: string): string {
  let d = dirname(resolve(file));
  while (!existsSync(join(d, "package.json")) && dirname(d) !== d) d = dirname(d);
  const at = join(existsSync(join(d, "package.json")) ? d : dirname(resolve(file)), ".antt", "run");
  mkdirSync(at, { recursive: true });
  return mkdtempSync(join(at, "r-"));
}
/** The skill that `antt init` copies into a project. */
export const skillFile = [resolve(here, "../skill/SKILL.md"), resolve(here, "../../skill/SKILL.md")].find(existsSync) ?? resolve(here, "../skill/SKILL.md");
/** A checked folder may be a copy with no packages of its own, so React is looked up from here too. */
export function packagesNearby(): string[] {
  const out: string[] = [];
  for (let d = here; ; d = dirname(d)) { const p = join(d, "node_modules"); if (existsSync(p)) out.push(p); if (dirname(d) === d) return out; }
}
