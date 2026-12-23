// Holds a team's own copies of shadcn/ui's components to what they should always
// do. Writes nothing in the project but .antt/ and, when asked, one list.
//
//   node antt/shadcn/run.mjs                    try every component it knows
//   node antt/shadcn/run.mjs select dialog      only these
//   node antt/shadcn/run.mjs --accept "why"     put today's findings aside, with the reason
//     --ui <folder>   where the components are, when components.json doesn't lead there
//     --also <file>   promises of your own, written like the ones in promises.jsx
//     --json          for other tools
//     --verbose       also list what was kept
import { fork } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { availableParallelism } from "node:os";
import { basename, dirname, join, relative, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import * as esbuild from "esbuild";
import { checkLife, lifeRules } from "../../anttscript/packages/checker/src/life.ts";
import { shapes } from "../lib/shape.mjs";

const here = dirname(fileURLToPath(import.meta.url)), self = fileURLToPath(import.meta.url), data = f => JSON.parse(readFileSync(join(here, f), "utf8"));
const plural = (n, w) => `${n} ${w}${n === 1 ? "" : "s"}`;
const stop = why => { console.error(why); process.exit(2); };

// ── Where things are ──
function above(dir, name) { for (let d = resolve(dir); ; d = dirname(d)) { if (existsSync(join(d, name))) return d; if (dirname(d) === d) return null; } }
/** A tsconfig may have comments and trailing commas. */
const loose = f => { try { return new Function(`return (${readFileSync(f, "utf8")})`)(); } catch { return {}; } };
function uiFolder(root) {
  const alias = data5(join(root, "components.json"))?.aliases, want = alias?.ui ?? (alias?.components ? `${alias.components}/ui` : null);
  if (!want) return null;
  for (const c of ["tsconfig.json", "tsconfig.app.json", "tsconfig.web.json", "jsconfig.json"]) {
    const t = existsSync(join(root, c)) ? loose(join(root, c)).compilerOptions : null;
    for (const [k, to] of Object.entries(t?.paths ?? {})) if (k.endsWith("*") && want.startsWith(k.slice(0, -1))) for (const p of to) { const d = resolve(root, t.baseUrl ?? ".", p.replace("*", want.slice(k.length - 1))); if (existsSync(d)) return d; }
  }
  for (const s of ["src", "."]) { const d = join(root, s, want.replace(/^[@~]\//, "")); if (existsSync(d)) return d; }
  return null;
}
const data5 = f => { try { return JSON.parse(readFileSync(f, "utf8")); } catch { return null; } };

// ── One component, in a process of its own ──
const make = `
import * as React from "react"
const seen = globalThis.__antt ??= { met: {}, start: "" }
/** A browser says how text got into a box. Base UI opens its list only when it was typed. */
const typed = () => { const P = window.InputEvent.prototype, d = Object.getOwnPropertyDescriptor(P, "inputType"); if (!d?.get || d.get.antt) return; const get = function () { return d.get.call(this) || "insertText" }; get.antt = true; Object.defineProperty(P, "inputType", { ...d, get }) }
const met = k => { const at = seen.start + " " + k; seen.met[at] = (seen.met[at] ?? 0) + 1 }
export function make(def, ui, more) {
  const Inner = def.draw(ui, more), keeps = {}, calls = {}
  const view = ({ __start, ...p }) => { seen.start = __start; return React.createElement(Inner, p) }
  for (const [k, p] of Object.entries(def.promises)) keeps[k] = (page, acts) => { if (!p.when(page, acts, seen.start)) return true; met(k); return p.holds(page, acts, seen.start) }
  if (def.popup) keeps.__popup = page => { if (page.has(def.popup)) met("__popup"); return true }
  for (const [k, p] of Object.entries(def.calls ?? {})) calls[k] = log => { if (!p.when(log)) return true; met(k); return p.holds(log) }
  return { view, life: { starts: Object.fromEntries(Object.entries(def.starts).map(([k, v]) => [k, { ...v, __start: k }])), acts: Object.fromEntries(Object.entries(def.acts).map(([k, a]) => [k, typeof a === "function" ? p => { typed(); a(p) } : a])), keeps, calls, except: def.except } }
}
`;
async function one({ root, name, file, on, wrapped, needsMore, from, work, source, noHiding }) {
  const dir = join(work, name.replace(/\W+/g, "-")); mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "make.mjs"), make);
  const contract = join(dir, `${basename(file, ".tsx")}.contract.jsx`), q = JSON.stringify;
  writeFileSync(contract, `import { contract } from "anttscript"
import * as ui from ${q(file)}
${needsMore.map((m, i) => `import * as m${i} from ${q(m)}`).join("\n")}
import { pack } from ${q(source)}
import { make } from "./make.mjs"
const made = make(pack[${q(name)}], { ...ui, __on: ${q(on)}, __wrapped: ${wrapped} }, { ${needsMore.map((m, i) => `${q(m)}: m${i}`).join(", ")} })
export default contract(made.view, { life: made.life })
`);
  // One date for the server's page and the browser's, so that a calendar draws the same day in both.
  const Real = Date, fixed = Real.UTC(2026, 0, 1);
  globalThis.Date = class extends Real { constructor(...a) { super(...(a.length ? a : [fixed])); } static now() { return fixed; } };
  await withAPage(root, dir, from);
  drawBetween(root);
  // Without this, React's Activity also hides and shows the page in the runs that try the promises.
  if (noHiding) createRequire(join(root, "x.js"))("react").Activity = undefined;
  const results = await checkLife(contract), met = globalThis.__antt?.met ?? {};
  return { results: results.map(({ file: _f, line: _l, ...r }) => r), met };
}
/** Radix and Base UI look for a page once, when they load, and never draw a popup without one. So they load with one. */
async function withAPage(root, dir, from) {
  const need = createRequire(join(root, "x.js")), { JSDOM } = tryEach(() => need("jsdom"), () => createRequire(import.meta.url)("jsdom"));
  const w = new JSDOM("<!doctype html><body></body>", { url: "http://localhost/", pretendToBeVisual: true }).window, was = {};
  for (const k of ["window", "document", "navigator", "HTMLElement", "Element", "Node", "Event", "KeyboardEvent", "MouseEvent", "HTMLInputElement", "SVGElement", "ShadowRoot", "MutationObserver", "getComputedStyle", "DocumentFragment"]) { was[k] = Object.getOwnPropertyDescriptor(globalThis, k); Object.defineProperty(globalThis, k, { value: k === "window" ? w : w[k], configurable: true, writable: true }); }
  w.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
  w.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} });
  const load = join(dir, "load.mjs");
  writeFileSync(load, from.map(m => `await import(${JSON.stringify(m)}).catch(() => {})`).join("\n"));
  restOfThePage(w);
  try { await import(pathToFileURL(load).href); } finally { for (const [k, d] of Object.entries(was)) if (d) Object.defineProperty(globalThis, k, d); else delete globalThis[k]; }
}
/** Everything else a page has by name. Newer Radix takes its functions from EventTarget, and Node's own doesn't fit a page. */
function restOfThePage(w) {
  for (const k of Object.getOwnPropertyNames(w)) if (/^[A-Z]/.test(k) && (!(k in globalThis) || /^(EventTarget|AbortController|AbortSignal)$/.test(k))) {
    const own = Object.getOwnPropertyDescriptor(globalThis, k), old = globalThis[k];
    try { Object.defineProperty(globalThis, k, { get: () => globalThis.window?.[k] ?? old, set(value) { Object.defineProperty(globalThis, k, { value, configurable: true, writable: true }); }, configurable: true, enumerable: own?.enumerable ?? false }); } catch { /* Node keeps this one. */ }
  }
}
/** Lets time pass after an act, not within it, so that React draws before the next timer runs. */
function drawBetween(root) {
  const React = createRequire(join(root, "x.js"))("react"), act = React.act, said = (globalThis.__antt ??= { met: {}, start: "" });
  if (!act) return;
  React.act = async f => {
    const r = await act(f);
    for (const [p, ms] of said.later?.splice(0) ?? []) for (const [i, at] of [0, 16, 34, 50, 100, 300].entries()) { const step = i === 5 ? Math.max(0, ms - 200) : Math.min(at, ms); if (step || !i) await act(async () => { p.wait(step); }); }
    return r;
  };
}
const tryEach = (...fs) => { let e; for (const f of fs) try { return f(); } catch (x) { e = x; } throw e; };

// ── What it means ──
function judge(name, def, info, { results, met }, known) {
  const out = [], own = known?.[info.on]?.[name] ?? {};
  const drawn = results.filter(r => r.promise === lifeRules.errors);
  const failed = drawn.find(r => r.status === "broken" && r.acts?.length === 0);
  if (!results.length) return [{ status: "not checked", why: "nothing could be drawn" }];
  if (failed) return [{ status: "not checked", why: `your copy couldn't be drawn by itself: ${failed.why}` }];
  if (results[0].status === "not checked") return [{ status: "not checked", why: results[0].why }];
  const opened = !def.popup || Object.keys(met).some(k => k.endsWith(" __popup"));
  const threw = drawn.find(r => r.status === "broken");
  if (!opened) return [{ status: "not checked", why: `it never opened here, so nothing about it was tried${threw ? `. After ${threw.acts.join(", ")}: ${threw.why}` : ""}` }];
  const byPromise = Map.groupBy(results.filter(r => r.promise !== "__popup"), r => r.promise);
  for (const [promise, rs] of byPromise) {
    const p = def.promises[promise] ?? def.calls?.[promise], bad = rs.filter(r => r.status === "broken").sort((a, b) => (a.acts?.length ?? 0) - (b.acts?.length ?? 0))[0];
    const tried = !p || rs.some(r => met[`${r.start} ${promise}`]), says = p?.says ?? promise, kind = p?.kind ?? "rule", runs = rs.reduce((n, r) => n + r.runs, 0);
    if (bad) out.push({ status: "broken", id: `${name}/${p ? promise : Object.keys(lifeRules).find(k => lifeRules[k] === promise)}`, kind, says, start: bad.start, acts: bad.acts ?? [], why: bad.why, ...(own[says] ? { reported: own[says] } : {}), whose: own[says] ? "shadcn" : info.edited.length ? "changed" : "came" });
    else out.push({ status: tried ? "kept" : "not checked", id: `${name}/${promise}`, kind, says, runs, ...(tried ? {} : { why: "its case never came up" }) });
  }
  return out;
}

// ── The command ──
async function main(argv) {
  const opt = {}, names = [];
  for (let i = 0; i < argv.length; i++) { const a = argv[i]; if (a === "--accept" || a === "--ui" || a === "--learn" || a === "--also") opt[a.slice(2)] = argv[++i]; else if (a.startsWith("--")) opt[a.slice(2)] = true; else names.push(a); }
  const root = above(process.cwd(), "components.json") ?? above(process.cwd(), "package.json");
  if (!root) stop("Run this inside a project that has a components.json.");
  const ui = opt.ui ? resolve(opt.ui) : uiFolder(root);
  if (!ui || !existsSync(ui)) stop(`I couldn't find your components from components.json. Say where they are: --ui src/components/ui`);
  const copies = data("copies.json").copies, known = existsSync(join(here, "known.json")) ? data("known.json").broken : {};
  const bundled = await esbuild.build({ entryPoints: [join(here, "promises.jsx")], bundle: true, write: false, format: "esm", platform: "node", packages: "external", jsx: "automatic", logLevel: "silent" });
  const at = join(root, ".antt"); mkdirSync(at, { recursive: true });
  if (!existsSync(join(at, ".gitignore"))) writeFileSync(join(at, ".gitignore"), "*\n");
  const work = mkdtempSync(join(at, "shadcn-")), code = join(work, "pack.mjs");
  writeFileSync(code, bundled.outputFiles[0].text);
  const { pack } = await import(pathToFileURL(code).href), more = opt.also ? resolve(opt.also) : null;
  if (more) { const b = await esbuild.build({ entryPoints: [more], bundle: true, write: false, format: "esm", platform: "node", packages: "external", jsx: "automatic", logLevel: "silent" }); writeFileSync(join(work, "more.mjs"), b.outputFiles[0].text); for (const [k, d] of Object.entries((await import(pathToFileURL(join(work, "more.mjs")).href)).pack)) pack[k] = { ...d, source: more }; }
  const jobs = [], skipped = [], kits = popupKits(ui);
  for (const [name, def] of Object.entries(pack)) {
    const component = def.file ?? name, file = join(ui, `${component}.tsx`);
    if (names.length && !names.includes(component)) continue;
    if (!existsSync(file)) continue;
    const text = readFileSync(file, "utf8"), s = shapes(text), missing = def.needs.filter(n => !s?.exports.includes(n));
    const edited = Object.entries(s?.parts ?? {}).filter(([n, h]) => !copies[component]?.[n]?.[h]).map(([n]) => n);
    const info = { on: /@base-ui/.test(text) || (s.base === "none" && usesBase(ui)) ? "base" : "radix", edited, file: relative(process.cwd(), file) };
    if (missing.length) { skipped.push({ name, info, result: [{ status: "not checked", why: `your copy has no ${missing.join(", ")}` }] }); continue; }
    const own = text.split(/\n(?=(?:export )?(?:function|const) )/).find(x => /^(export )?(function|const) CommandDialog\b/.test(x)) ?? "";
    jobs.push({ name, def, info, job: { root, name, file, on: info.on, wrapped: /<Command\b/.test(own), needsMore: def.with ?? [], from: kits, work, source: def.source ?? join(here, "promises.jsx"), noHiding: !!def.except?.hidden } });
  }
  const done = [...skipped], t0 = Date.now();
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(availableParallelism(), jobs.length || 1) }, async () => {
    while (next < jobs.length) {
      const j = jobs[next++], t = Date.now(), r = await run(j.job);
      done.push({ name: j.name, info: j.info, ms: Date.now() - t, result: r.error ? [{ status: "not checked", why: r.error }] : judge(j.name, j.def, j.info, r, known) });
    }
  }));
  rmSync(work, { recursive: true, force: true });
  done.sort((a, b) => a.name.localeCompare(b.name));
  finish(done, { root, opt, seconds: (Date.now() - t0) / 1000, copies });
}
/** The packages under any of the components that draw popups. A command dialog, for one, gets Radix through the dialog. */
const popupKits = ui => [...new Set(readdirSync(ui).filter(f => /\.[jt]sx?$/.test(f)).flatMap(f => [...readFileSync(join(ui, f), "utf8").matchAll(/from\s+["']([^"'.~][^"']*)["']/g)].map(m => m[1])).filter(m => /^(@radix-ui\/|radix-ui|@base-ui|cmdk|vaul|react-day-picker|input-otp|react-aria|@react-aria|@headlessui\/|@floating-ui\/|embla)/.test(m)))];
const usesBase = ui => { try { return /@base-ui/.test(readFileSync(join(ui, "button.tsx"), "utf8") + readFileSync(join(ui, "dialog.tsx"), "utf8")); } catch { return false; } };
const run = job => new Promise(ok => {
  const c = fork(self, [], { env: { ...process.env, ANTT_ONE: "1", NODE_ENV: "development", TZ: "UTC" }, stdio: ["ignore", "ignore", "pipe", "ipc"] });
  let err = "", got = null; const clock = setTimeout(() => { got ??= { error: "it took longer than two minutes" }; c.kill(); }, 120_000);
  c.stderr.on("data", d => { err += d; }); c.on("message", m => { got = m; }); c.on("exit", () => { clearTimeout(clock); ok(got ?? { error: `it stopped: ${err.trim().split("\n").find(l => /Error/.test(l)) ?? "no reason given"}` }); });
  c.send(job);
});

function finish(done, { root, opt, seconds }) {
  const listFile = join(here, "accepted.json"), accepted = existsSync(listFile) ? JSON.parse(readFileSync(listFile, "utf8")) : {};
  const all = done.flatMap(d => d.result.map(r => ({ ...r, component: d.name, info: d.info }))), broken = all.filter(r => r.status === "broken"), fresh = broken.filter(r => !(r.id in accepted));
  if (opt.learn) { console.log(JSON.stringify(Object.fromEntries(done.map(d => [d.name, d.result.filter(r => r.status === "broken").map(r => r.says)]).filter(([, l]) => l.length)))); return; }
  if (opt.json) console.log(JSON.stringify({ version: 1, seconds, components: done.map(d => ({ name: d.name, file: d.info.file, on: d.info.on, changed: d.info.edited, results: d.result })) }));
  else say(done, fresh, broken.length - fresh.length, seconds, opt);
  if (typeof opt.accept === "string" && opt.accept.trim()) { for (const r of fresh) accepted[r.id] = opt.accept; writeFileSync(listFile, JSON.stringify(accepted, null, 2) + "\n"); console.log(`\nPut ${plural(fresh.length, "finding")} aside in ${relative(root, listFile)}, with your reason.`); return; }
  process.exitCode = fresh.some(r => r.kind !== "choice") ? 1 : all.some(r => r.status === "kept") ? 0 : 2;
}
function say(done, fresh, aside, seconds, opt) {
  const l = [], show = r => l.push(`  ${r.component}: ${r.says}`, `      ${r.acts.length ? `after ${r.acts.join(", ")}` : "as soon as it's drawn"}, from "${r.start}"${/^(ids|references|focus|errors|twice|hidden|server|leftovers)$/.test(r.id.split("/")[1]) ? `. ${r.why.replace(/^after .*?: /, "")}` : ""}`, `      ${r.info.file}  (${r.id}${r.reported ? `, shadcn-ui/ui#${r.reported}` : ""})`);
  const group = (title, note, rs) => { if (rs.length) { l.push("", `${title} (${rs.length})`, `  ${note}`); rs.forEach(show); } };
  const real = fresh.filter(r => r.kind !== "choice");
  group("Broken since your copy was changed", "shadcn's own copy keeps these, and your file isn't the one that came from it.", real.filter(r => r.whose === "changed"));
  group("Broken in shadcn's own copy too", "Already reported to shadcn, under the number beside each. Yours to fix or to live with.", real.filter(r => r.whose === "shadcn"));
  group("Broken as it came", "The file does what shadcn's did. Look at the versions of the packages under it.", real.filter(r => r.whose === "came"));
  group("Different from shadcn, maybe on purpose", "These never fail.", fresh.filter(r => r.kind === "choice"));
  const lost = done.filter(d => d.result.length === 1 && d.result[0].status === "not checked");
  if (lost.length) l.push("", `Not checked (${lost.length})`, ...lost.map(d => `  ${d.name}: ${d.result[0].why}`));
  const some = done.filter(d => !lost.includes(d)).flatMap(d => d.result.filter(r => r.status === "not checked").map(r => `  ${d.name}: ${r.says}. ${r.why}`));
  if (some.length) l.push("", `Not checked, in components that were (${some.length})`, ...some);
  if (opt.verbose) l.push("", "Kept", ...done.flatMap(d => d.result.filter(r => r.status === "kept").map(r => `  ${d.name}: ${r.says}`)));
  const kept = done.reduce((n, d) => n + d.result.filter(r => r.status === "kept").length, 0), files = new Map(done.map(d => [d.info.file, d.info.edited.length]));
  console.log([`${plural(files.size, "component")} read. Still doing what shadcn's did: ${[...files.values()].filter(n => !n).length}. Changed: ${[...files.values()].filter(Boolean).length}.`,
    `${kept} promises kept, ${plural(fresh.length, "finding")}${aside ? `, and ${aside} put aside earlier` : ""}. ${seconds.toFixed(0)} seconds, in a simulated page. No browser was used, so nothing here is about sizes, colors, scrolling or touch.`, ...l].join("\n"));
}

if (process.env.ANTT_ONE && process.send) process.once("message", async job => { let r; try { r = await one(job); } catch (e) { r = { error: String(e?.errors?.[0]?.text ?? e?.message ?? e).split("\n")[0] }; } process.send(r, () => process.exit(0)); });
else await main(process.argv.slice(2));
