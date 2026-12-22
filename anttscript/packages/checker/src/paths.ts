// Where the other packages' files are, in this repo and once installed.
import { existsSync } from "node:fs";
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
export const browserFile = (name: "frame" | "sweep"): string => resolve(here, "../browser", name + ext);
export const quickWorker = resolve(here, "quick-worker" + ext);
export const fontFile = (weight: number): string => require.resolve(`@fontsource/inter/files/inter-latin-${weight}-normal.woff2`);
/** The skill that `antt init` copies into a project. */
export const skillFile = [resolve(here, "../skill/SKILL.md"), resolve(here, "../../skill/SKILL.md")].find(existsSync) ?? resolve(here, "../skill/SKILL.md");
/** A checked folder may be a copy with no packages of its own, so React is looked up from here too. */
export function packagesNearby(): string[] {
  const out: string[] = [];
  for (let d = here; ; d = dirname(d)) { const p = join(d, "node_modules"); if (existsSync(p)) out.push(p); if (dirname(d) === d) return out; }
}
