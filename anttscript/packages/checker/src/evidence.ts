// How each promise was verified, and what makes that lapse. A browser's answer
// and a person's word are kept in `antt.evidence.json`, with a fingerprint of
// everything they rest on. When any of it changes, the promise goes back to not
// verified. A record is never called proved, and never counts in CI, where the
// check runs again.
import { createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, relative, resolve, sep } from "node:path";
import * as esbuild from "esbuild";
import type { Outcome } from "./behavior.ts";
import type { ContractResult } from "./contracts.ts";
import { browserFile, cssPath, fontFile, packagesNearby } from "./paths.ts";
import { actions, plainFiles, publicSettings, webParts } from "./load.ts";
import { ConfigError } from "./project.ts";
import type { AnttReport } from "./report.ts";

/** From the strongest to the weakest. Only `antt-prove` proves, so `antt check` never says `proved`. */
export type How = "proved" | "checked" | "read" | "browser" | "judged" | "approved";
export const howSaid: Record<How, string> = {
  proved: "proved for every input", checked: "checked on cases", read: "checked by reading the code",
  browser: "run in a browser", judged: "judged by a model", approved: "approved by a person",
};
/** One promise, and what stands behind it. `how` is null when nothing does. */
export interface Evidence { file: string; line: number; promise: string; how: How | null; state: "kept" | "broken" | "not verified" | "waits for a person"; say: string }

export const evidenceName = "antt.evidence.json";
/** What a result rests on. Each part has its own hash, so a message can say which one changed. */
export type Rests = Record<"component" | "contract" | "tokens" | "fonts" | "packages" | "checker", string>;
export interface BrowserRecord { browser: string; at: string; on: Rests; kept: string[]; broken: string[]; unsure: string[] }
export interface PersonRecord { verdict: "approved" | "rejected"; by: string; at: string; reason?: string; on: Rests }
export interface ContractRecord { browser?: BrowserRecord; people?: Record<string, PersonRecord> }
export interface Records { [contract: string]: ContractRecord }

const said: Record<keyof Rests, string> = { component: "the component or something it uses", contract: "the contract", tokens: "the tokens or the measured limits", fonts: "a font", packages: "a package", checker: "AnTTScript itself" };
const hash = (parts: (string | Buffer)[]) => { const h = createHash("sha256"); for (const p of parts) { h.update(String(p.length)); h.update(p); } return h.digest("base64url").slice(0, 22); };
const slash = (p: string) => p.split(sep).join("/"), require = createRequire(import.meta.url);

/** Reads every file that ends up on the page for one contract. */
export async function fingerprint(contract: string, root: string, settings: unknown = null): Promise<Rests> {
  const at = resolve(contract), built = await esbuild.build({
    entryPoints: [at], absWorkingDir: resolve(root), bundle: true, format: "esm", write: false, outdir: "out", metafile: true, jsx: "automatic", logLevel: "silent", conditions: ["browser"], nodePaths: packagesNearby(),
    define: { ...publicSettings(at), "process.env.NODE_ENV": '"production"' }, loader: plainFiles, plugins: [webParts(resolve(root), true), actions(resolve(root))],
  });
  const parts: Record<keyof Rests, string[]> = { component: [], contract: [], tokens: [], fonts: [], packages: [], checker: [] };
  for (const f of Object.keys(built.metafile.inputs).map(i => resolve(root, i)).filter(existsSync).sort()) {
    const name = slash(f), kind: keyof Rests = f === at ? "contract" : /\.(woff2?|ttf|otf)$/.test(f) ? "fonts" : name.includes("/node_modules/") ? "packages" : /\.(css|scss|less)$|(^|\/)[^/]*(tokens?|theme)[^/]*$/i.test(name) ? "tokens" : "component";
    // Installed packages move around, so only their own path counts.
    parts[kind].push(kind === "packages" ? name.slice(name.lastIndexOf("/node_modules/")) : slash(relative(root, f)), readFileSync(f, "base64"));
  }
  parts.tokens.push(readFileSync(cssPath, "base64"), JSON.stringify(settings));
  parts.fonts.push(...[400, 600].map(w => readFileSync(fontFile(w), "base64")));
  parts.checker.push(...(["frame", "sweep", "drawn"] as const).map(f => readFileSync(browserFile(f), "base64")));
  return Object.fromEntries(Object.entries(parts).map(([k, v]) => [k, hash(v)])) as Rests;
}
/** The first thing that changed, in words, or null. */
export const changed = (then: Rests, now: Rests): string | null => { const k = (Object.keys(said) as (keyof Rests)[]).find(k => then[k] !== now[k]); return k ? said[k] : null; };

/** The Chromium that this project's Playwright would start, or null when there is no Playwright. */
export function browserHere(): string | null {
  try { const list = JSON.parse(readFileSync(join(dirname(require.resolve("playwright-core/package.json", { paths: [process.cwd(), dirname(require.resolve("playwright/package.json"))] })), "browsers.json"), "utf8")); return `Chromium ${list.browsers.find((b: any) => b.name === "chromium").browserVersion}`; } catch { return null; }
}

export function readRecords(root: string): Records {
  const file = join(root, evidenceName);
  if (!existsSync(file)) return {};
  let raw: any;
  try { raw = JSON.parse(readFileSync(file, "utf8")); } catch (e) { throw new ConfigError(`${file} isn't valid JSON: ${(e as Error).message}`); }
  if (raw?.version !== 1 || typeof raw.contracts !== "object" || raw.contracts === null) throw new ConfigError(`${file} isn't in the form this version writes`);
  return raw.contracts;
}
export function writeRecords(root: string, r: Records): void {
  const contracts = Object.fromEntries(Object.entries(r).filter(([f, c]) => existsSync(join(root, f)) && (c.browser || Object.keys(c.people ?? {}).length)).sort(([a], [b]) => (a < b ? -1 : 1)));
  writeFileSync(join(root, evidenceName), JSON.stringify({ version: 1, about: "What a browser or a person said, and a fingerprint of what it rests on. antt writes it. In CI it doesn't count.", contracts }, null, 2) + "\n");
}

/** The promises that need a browser, by the names a record uses. */
export function browserPromises(r: ContractResult): { promise: string; state: "kept" | "broken" | "unsure" }[] {
  const worst = { kept: 0, unsure: 1, broken: 2 }, out = new Map<string, "kept" | "broken" | "unsure">(), put = (p: string, s: "kept" | "broken" | "unsure") => { const old = out.get(p) ?? "kept"; out.set(p, worst[s] > worst[old] ? s : old); };
  const add = (p: string, ok: boolean) => put(p, ok ? "kept" : "broken");
  for (const l of r.layout) add(l.promise, l.ok);
  for (const s of r.styles) add(`${s.part} tokens`, s.ok);
  for (const m of r.measured ?? []) put(`measured ${m.rule}`, !m.ok ? "broken" : m.unsure ? "unsure" : "kept");
  return [...out].map(([promise, state]) => ({ promise, state }));
}
/** Remembers a run. A contract with a problem of its own isn't remembered, since some of it never ran. */
export function record(records: Records, r: ContractResult, file: string, on: Rests, browser: string, day: string): void {
  const all = browserPromises(r), of = (s: string) => all.filter(p => p.state === s).map(p => p.promise).sort();
  if (r.problems.length) { delete records[file]?.browser; return; }
  records[file] = { ...records[file], browser: { browser, at: day, on, kept: of("kept"), broken: of("broken"), unsure: of("unsure") } };
}

/** What a record is worth now. */
export function standing(rec: { on: Rests; at: string } | undefined, now: Rests): { stands: boolean; why: string } {
  if (!rec) return { stands: false, why: "no browser has run it" };
  const c = changed(rec.on, now);
  return c ? { stands: false, why: `${c} changed since ${rec.at}` } : { stands: true, why: `nothing it rests on has changed since ${rec.at}` };
}
/** The promises of one contract that need a browser, when none ran now. */
export function fromRecord(file: string, promises: { promise: string; line: number }[], rec: BrowserRecord | undefined, now: Rests, here: string | null): Evidence[] {
  const s = standing(rec, now), other = rec && here !== rec.browser ? (here ? `it was run in ${rec.browser}, and this project now uses ${here}` : `it was run in ${rec.browser}, and there is no Playwright here to compare with`) : null;
  return promises.map(({ promise, line }) => {
    const base = { file, line, promise };
    if (!rec || !s.stands || other) return { ...base, how: null, state: "not verified", say: !rec ? s.why : !s.stands ? s.why : other! };
    if (rec.broken.includes(promise)) return { ...base, how: "browser", state: "broken", say: `broken in ${rec.browser} on ${rec.at}, and nothing has changed since` };
    return rec.kept.includes(promise) ? { ...base, how: "browser", state: "kept", say: `last run in ${rec.browser} on ${rec.at}, and ${s.why}` } : { ...base, how: null, state: "not verified", say: rec.unsure.includes(promise) ? `${rec.browser} ran it on ${rec.at}, and some of it couldn't be measured` : "no browser has run it" };
  });
}

/** Every promise in a report, with what stands behind it. */
export function evidenceOf(r: Pick<AnttReport, "behavior" | "contracts"> & { ranIn?: string | undefined; recorded?: Evidence[] | undefined }): Evidence[] {
  const out: Evidence[] = r.behavior.map((o: Outcome) => ({
    file: o.file, line: o.line, promise: `${o.about}: ${o.promise}`, how: o.status === "not checked" ? null : o.read ? "read" : "checked", state: o.status === "checked" ? "kept" : o.status === "broken" ? "broken" : "not verified",
    say: o.status === "not checked" ? (o.why ?? "it couldn't be tried") : o.read ? "checked by reading the code" : `checked on ${o.cases.toLocaleString("en-US")} ${o.cases === 1 ? "case" : "cases"}${o.all ? "" : ", which is a sample"}`,
  }));
  const where = r.ranIn ? `run in ${r.ranIn}` : "run in a browser";
  for (const c of r.contracts) {
    for (const l of c.layout) out.push({ file: c.file, line: l.line, promise: l.promise, how: "browser", state: l.ok ? "kept" : "broken", say: `${where}: ${l.say}` });
    for (const s of c.styles) out.push({ file: c.file, line: s.line, promise: `${s.part} tokens`, how: "browser", state: s.ok ? "kept" : "broken", say: `${where}: ${s.say}` });
    for (const m of c.measured ?? []) out.push({ file: c.file, line: m.line, promise: `measured ${m.rule}`, how: m.ok === null ? null : "browser", state: m.ok === null ? "not verified" : m.ok ? "kept" : "broken", say: `${where}: ${m.say}` });
  }
  return [...out, ...(r.recorded ?? [])];
}
/** One line for each way, the strongest first. */
export function sumUp(all: Evidence[]): string[] {
  const n = (f: (e: Evidence) => boolean) => all.filter(f).length, out: string[] = [];
  for (const how of Object.keys(howSaid) as How[]) { const k = n(e => e.how === how && e.state === "kept"); if (k) out.push(`${k.toLocaleString("en-US")} ${howSaid[how]}`); }
  for (const state of ["broken", "not verified", "waits for a person"] as const) { const k = n(e => e.state === state); if (k) out.push(`${k.toLocaleString("en-US")} ${state === "waits for a person" && k > 1 ? "wait for a person" : state}`); }
  return out;
}
