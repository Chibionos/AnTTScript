// Draws one component in a process of its own, and says what the checker found.
import { fork } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { availableParallelism } from "node:os";
import { join } from "node:path";
import { checkLife, lifeRules } from "../../anttscript/packages/checker/src/life.ts";

// ── One component, in a process of its own ──
const make = `
import * as React from "react"
const seen = globalThis.__antt ??= { met: {} }
const met = (start, k) => { const at = start + " " + k; seen.met[at] = (seen.met[at] ?? 0) + 1 }
/** jsdom draws nothing, so nothing is ever at a point, and it has no innerText. */
const drawn = Inner => function Drawn(p) { if (typeof document !== "undefined") { document.elementFromPoint ??= () => null; if (!("innerText" in HTMLElement.prototype)) Object.defineProperty(HTMLElement.prototype, "innerText", { configurable: true, get() { return this.textContent } }) } return React.createElement(Inner, p) }
export function make(def, ui, more) {
  const keeps = {}, calls = {}
  for (const [k, p] of Object.entries(def.promises)) keeps[k] = (page, acts, start) => { if (!p.when(page, acts, start)) return true; met(start, k); return p.holds(page, acts, start) }
  if (def.popup) keeps.__popup = (page, _acts, start) => { if (page.has(def.popup)) met(start, "__popup"); return true }
  for (const [k, p] of Object.entries(def.calls ?? {})) calls[k] = (log, start) => { if (!p.when(log, start)) return true; met(start, k); return p.holds(log, start) }
  return { view: drawn(def.draw(ui, more)), life: { starts: def.starts, acts: def.acts, keeps, calls, except: def.except } }
}
`;
/** `ui` is the code that gets the components: imports, and an object called ui. */
async function one({ root, name, ui, more = [], work, source, noHiding }) {
  const dir = join(work, name.replace(/\W+/g, "-")); mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "make.mjs"), make);
  const contract = join(dir, `${name.replace(/\W+/g, "-")}.contract.jsx`), q = JSON.stringify;
  writeFileSync(contract, `import { contract } from "anttscript"
${ui}
${more.map((m, i) => `import * as m${i} from ${q(m)}`).join("\n")}
import { pack } from ${q(source)}
import { make } from "./make.mjs"
const made = make(pack[${q(name)}], ui, { ${more.map((m, i) => `${q(m)}: m${i}`).join(", ")} })
export default contract(made.view, { life: made.life })
`);
  // The rules that need nothing written run while a component is hidden and shown again too, even when that rule is left out.
  if (noHiding) createRequire(join(root, "x.js"))("react").Activity = undefined;
  const results = await checkLife(contract), met = globalThis.__antt?.met ?? {};
  return { results: results.map(({ file: _f, line: _l, ...r }) => r), met };
}

/** `self` is the file that was started, which has to call `answer` first. */
export const run = (self, job) => new Promise(ok => {
  const c = fork(self, [], { env: { ...process.env, ANTT_ONE: "1", NODE_ENV: "development", TZ: "UTC" }, stdio: ["ignore", "ignore", "pipe", "ipc"] });
  let err = "", got = null; const minutes = job.minutes ?? 2, clock = setTimeout(() => { got ??= { error: `it took longer than ${minutes} minutes` }; c.kill(); }, minutes * 60_000);
  c.stderr.on("data", d => { err += d; }); c.on("message", m => { got = m; }); c.on("exit", () => { clearTimeout(clock); ok(got ?? { error: `it stopped: ${err.trim().split("\n").find(l => /Error/.test(l)) ?? "no reason given"}` }); });
  c.send(job);
});
/** In a process that `run` started, does the job and ends. Anywhere else it does nothing. */
export async function answer() {
  if (!process.env.ANTT_ONE || !process.send) return false;
  process.once("message", async job => { let r; try { r = await one(job); } catch (e) { r = { error: String(e?.errors?.[0]?.text ?? e?.message ?? e).split("\n")[0] }; } process.send(r, () => process.exit(0)); });
  return true;
}
/** Does the jobs a few at a time, and gives each its results. */
export async function each(jobs, self, use) {
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(availableParallelism(), jobs.length || 1) }, async () => { while (next < jobs.length) { const j = jobs[next++], t = Date.now(); use(j, await run(self, j.job), Date.now() - t); } }));
}

// ── What it means ──
export function judge(name, def, info, { results, met }, own = {}) {
  const out = [];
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
    else out.push({ status: tried ? "kept" : "not checked", id: `${name}/${promise}`, kind, says, runs, ...(tried ? {} : { why: p?.unmet ?? "its case never came up" }) });
  }
  return out;
}

