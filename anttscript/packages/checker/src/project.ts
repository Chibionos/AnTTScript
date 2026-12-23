// What antt needs to know about the project it runs in: which files to read,
// what the team turned off, and which findings were there before.
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import { wrongMeasures } from "./measure.ts";
import type { Measures } from "./measure.ts";
import { rules } from "./rules.ts";
import type { Finding, RulesReport } from "./rules.ts";

export interface Config {
  /** Folders and files to leave out, from the top of the project. `*` stands for any part of one name, `**` for any folders. */
  exclude: string[];
  /** Built-in rules to turn off, each with the reason. */
  off: Record<string, string>;
  /** Whether a server draws the first page. Left out, it's worked out from the code. */
  server?: boolean;
  /** Public settings that the build writes into the page, for a machine without the project's `.env` files. Never a secret. */
  env?: Record<string, string>;
  /** What to measure on every screen that a contract draws. */
  measures?: Measures;
  /** A model that compares new screens with the examples in `antt.taste`. */
  judge?: { file: string; missed: number; falseAlarms: number; sendsTo?: string };
}
export const configName = "antt.config.json", baselineName = "antt.baseline.json";
export class ConfigError extends Error { override name = "ConfigError"; }

/** The nearest folder at or above `dir` that has the file. */
export function above(dir: string, name: string): string | null {
  for (let d = resolve(dir); ; d = dirname(d)) { if (existsSync(join(d, name))) return d; if (dirname(d) === d) return null; }
}
const parse = (file: string): any => { try { return JSON.parse(readFileSync(file, "utf8")); } catch (e) { throw new ConfigError(`${file} isn't valid JSON: ${(e as Error).message}`); } };

/** Says what is wrong with the judge's settings, or null. */
export function wrongJudge(j: any): string | null {
  if (typeof j !== "object" || j === null || typeof j.file !== "string") return "judge needs a file";
  for (const k of ["missed", "falseAlarms"]) if (typeof j[k] !== "number" || !(j[k] >= 0 && j[k] <= 1)) return `judge.${k} has to be from 0 to 1. It is yours to choose, so there is no default`;
  return j.sendsTo === undefined || typeof j.sendsTo === "string" ? null : "judge.sendsTo has to be text";
}

export function readConfig(dir: string): { config: Config; root: string } {
  const at = above(dir, configName), config: Config = { exclude: [], off: {} };
  if (!at) return { config, root: above(dir, "package.json") ?? resolve(dir) };
  const file = join(at, configName), raw = parse(file), wrong = (why: string) => { throw new ConfigError(`${file}: ${why}`); };
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) wrong("it has to hold an object");
  for (const k of Object.keys(raw)) if (!["$schema", "exclude", "off", "server", "env", "measures", "judge"].includes(k)) wrong(`it doesn't know "${k}". It knows exclude, off, server, env, measures and judge`);
  if (raw.exclude !== undefined && !(Array.isArray(raw.exclude) && raw.exclude.every((x: unknown) => typeof x === "string"))) wrong("exclude has to be a list of paths");
  if (raw.server !== undefined && typeof raw.server !== "boolean") wrong("server has to be true or false");
  if (raw.env !== undefined && !(typeof raw.env === "object" && raw.env !== null && Object.entries(raw.env).every(([k, v]) => /^\w+$/.test(k) && typeof v === "string"))) wrong("env has to be names with text");
  const odd = (raw.measures !== undefined && wrongMeasures(raw.measures)) || (raw.judge !== undefined && wrongJudge(raw.judge));
  if (odd) wrong(odd);
  for (const [k, v] of Object.entries(raw.off ?? {})) {
    if (!rules.some(r => r.id === k)) wrong(`there is no rule "${k}". The rules are ${rules.map(r => r.id).join(", ")}`);
    if (typeof v !== "string" || !v.trim()) wrong(`say why "${k}" is off, as text`);
  }
  return { config: { ...config, ...raw }, root: at };
}

const skipped = /(^|\/)(node_modules|dist|build|out|coverage|vendor|__tests__|__mocks__|\.[^/]+)(\/|$)|\.(test|spec|stories|story|bench)\.[^/]+$|\.min\.\w+$|\.d\.[cm]?ts$|\.contract\.tsx?$/;
const wanted = /\.([cm]?[jt]sx?|css|scss|less)$/;
const matcher = (pattern: string) => new RegExp(`^${pattern.replace(/\/$/, "").replace(/[.+^${}()|[\]\\]/g, "\\$&").replace(/\*\*\/?|\*|\?/g, m => (m.startsWith("**") ? "(?:.*/)?" : m === "*" ? "[^/]*" : "[^/]"))}(?:/|$)`);

/** The project's own source files. Inside a git repo, only files that git doesn't ignore. */
export function projectFiles(dir: string, config: Config = { exclude: [], off: {} }, root = resolve(dir)): string[] {
  const from = resolve(dir), out = config.exclude.map(matcher);
  if (!existsSync(from)) throw new ConfigError(`${dir} doesn't exist`);
  if (statSync(from).isFile()) return [from];
  let all: string[];
  try { all = execFileSync("git", ["ls-files", "-co", "--exclude-standard", "-z"], { cwd: from, encoding: "utf8", maxBuffer: 1 << 30, stdio: ["ignore", "pipe", "ignore"] }).split("\0").filter(Boolean).map(f => join(from, f)).filter(existsSync); }
  catch { all = []; const walk = (d: string): void => { for (const e of readdirSync(d, { withFileTypes: true })) { if (e.name === "node_modules" || e.name.startsWith(".")) continue; const p = join(d, e.name); if (e.isDirectory()) walk(p); else all.push(p); } }; walk(from); }
  const slash = (p: string) => p.split(sep).join("/");
  return all.filter(f => wanted.test(f) && !skipped.test(slash(relative(from, f))) && !out.some(x => x.test(slash(relative(root, f))))).sort();
}

/** A finding without its line, so that moving code around doesn't make it a new one. */
const key = (f: Finding, root: string) => `${f.rule} ${relative(root, f.file).split(sep).join("/")} ${f.message.replace(/on line \d+/, "on another line")}`;
export function writeBaseline(root: string, found: Finding[]): void {
  const counts: Record<string, number> = {};
  for (const f of found) { const k = key(f, root); counts[k] = (counts[k] ?? 0) + 1; }
  writeFileSync(join(root, baselineName), JSON.stringify({ about: "Findings that were here when AnTTScript was added. They don't fail the check. Delete a line once it's fixed.", findings: Object.fromEntries(Object.entries(counts).sort(([a], [b]) => (a < b ? -1 : 1))) }, null, 2) + "\n");
}
/** Splits findings into new ones, and ones that the baseline already lists. */
export function sinceBaseline(root: string, r: RulesReport): { fresh: Finding[]; known: Finding[]; fixed: number } {
  const file = join(root, baselineName), left: Record<string, number> = existsSync(file) ? { ...parse(file).findings } : {}, fresh: Finding[] = [], known: Finding[] = [];
  for (const f of r.findings) { const k = key(f, root); if (left[k]) { left[k]!--; known.push(f); } else fresh.push(f); }
  return { fresh, known, fixed: Object.values(left).reduce((n, x) => n + x, 0) };
}
/** Files that differ from a commit, with ones git doesn't track yet. */
export function changedSince(dir: string, ref: string): Set<string> {
  const git = (...a: string[]) => execFileSync("git", a, { cwd: dir, encoding: "utf8", maxBuffer: 1 << 30, stdio: ["ignore", "pipe", "pipe"] });
  let top: string, list: string;
  try { top = git("rev-parse", "--show-toplevel").trim(); list = git("diff", "--name-only", "-z", "--end-of-options", ref) + git("ls-files", "-o", "--exclude-standard", "--full-name", "-z"); }
  catch { throw new ConfigError(`git doesn't know "${ref}" here`); }
  return new Set(list.split("\0").filter(Boolean).map(f => join(top, f)));
}
