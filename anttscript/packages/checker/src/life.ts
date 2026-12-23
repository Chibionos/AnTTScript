// Puts one component on a page and uses it, in every short order of acts. The
// page is jsdom, so this needs no browser and knows nothing about size, color
// or touch. Some rules hold for every component, with nothing written.
import { runInNewContext } from "node:vm";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { basename, dirname, join } from "node:path";
import ts from "ts-ast";
import type { Life, LifeRule, Page, Person } from "anttscript";
import type { Outcome } from "./behavior.ts";
import { bundleFor } from "./load.ts";
import type { Loaded } from "./load.ts";
import { neverRan, regionsOf, sayUnmet } from "./cover.ts";
import { lineOf, parse, withMarks } from "./source.ts";

export interface LifeResult { file: string; line: number; start: string; promise: string; status: "checked" | "broken" | "not checked"; runs: number; acts?: string[]; why?: string }
export const lifeRules: Readonly<Record<LifeRule, string>> = {
  ids: "no id is used twice", references: "every label, description and highlight that ARIA names is on the page", focus: "the focus is never lost to the page itself",
  errors: "nothing throws, and React reports no error", twice: "it calls the same things when React starts it twice", hidden: "hiding it and showing it again changes nothing",
  server: "a server and a browser draw the same first page", leftovers: "it leaves no listener or interval behind",
};
const DEPTH = 3, MAX_RUNS = 1_000;

/** Which parts a contract has, read without running it. */
export function contractParts(file: string): Map<string, number> {
  const sf = parse(file, readFileSync(file, "utf8")), out = new Map<string, number>();
  const visit = (n: ts.Node): void => {
    if (ts.isCallExpression(n) && n.expression.getText(sf) === "contract" && n.arguments[1] && ts.isObjectLiteralExpression(n.arguments[1])) for (const p of n.arguments[1].properties) if (p.name) out.set(p.name.getText(sf), lineOf(sf, p));
    ts.forEachChild(n, visit);
  };
  visit(sf);
  return out;
}

/** The project's own copy of a package, so that the component and this use the same React. */
const need = (from: string, name: string): any => createRequire(join(dirname(from), "x.js"))(name);
type Log = { name: string; args: unknown[] }[];
const shown = (v: unknown) => { try { return JSON.stringify(v, (_k, x) => (typeof x === "function" ? "a function" : x && typeof x === "object" && ("nativeEvent" in x || "ownerDocument" in x) ? "a page object" : x)) ?? "undefined"; } catch { return "something"; } };
/** The things a page has that Node doesn't, for as long as `use` runs. */
const pageNames = ["window", "document", "navigator", "getComputedStyle", "localStorage", "sessionStorage", "location", "history", "CSS", "getSelection"];
/** What the language itself has. Everything else with a capital that a page has is the page's own, such as `EventTarget`. */
const language = new Set<string>(runInNewContext("Object.getOwnPropertyNames(globalThis)"));

export async function checkLife(file: string): Promise<LifeResult[]> {
  const parts = contractParts(file), line = parts.get("life");
  if (!line) return [];
  const none = (why: string): LifeResult[] => [{ file, line, start: "", promise: "life", status: "not checked", runs: 0, why }];
  let React: any, ReactDOM: any, Server: any, JSDOM: any;
  try { React = need(file, "react"); Server = need(file, "react-dom/server"); } catch { return none("React and react-dom aren't installed here"); }
  if (Number(String(React.version).split(".")[0]) < 18) return none(`it needs React 18 or newer, and this is ${React.version}`);
  try { JSDOM = need(file, "jsdom").JSDOM; } catch { try { JSDOM = createRequire(import.meta.url)("jsdom").JSDOM; } catch { return none("jsdom isn't installed. Run: npm install --save-dev jsdom"); } }
  // React decides once, when it loads, whether there is a page. So give it one.
  let page: ReturnType<typeof world>;
  try { page = world(JSDOM); } catch (e) { return none(process.versions.bun ? "this jsdom doesn't start under Bun. Run it with Node: npx antt check" : `jsdom doesn't start: ${(e as Error).message}`); }
  try { ReactDOM = need(file, "react-dom/client"); } finally { page.close(); }
  const act: (f: () => unknown) => Promise<void> = React.act ?? need(file, "react-dom/test-utils").act;

  const cant = (e: unknown) => none(`it can't be loaded: ${String((e as Error)?.message ?? e).split("\n").slice(0, 3).join(" ").slice(0, 300)}`);
  let made: Loaded, onServer: Loaded | undefined, server: any, noServer: string | null = null, mine: any, early: Listens[] = [];
  try { made = await bundleFor(file, "page", [{ name: "antt-marks", setup(b) { b.onLoad({ filter: /\.contract\.tsx?$/, namespace: "file" }, a => (a.path === file ? { contents: withMarks(file, readFileSync(file, "utf8")), loader: file.endsWith("x") ? "tsx" : "ts" } : null)); } }]); } catch (e) { return cant(e); }
  // A promise that fails with nobody waiting belongs to the run it happened in, and must not end the check.
  let lost: string[] = [];
  const stray = (e: unknown) => { lost.push(`a promise failed and nothing handled it: ${(e as Error)?.message ?? e}`); };
  process.on("unhandledRejection", stray);
  try {
    // One copy runs where there is no page, as it would on a server.
    try { mine = (await inPage(JSDOM, async w => { await made.packages(); early = w.listens(); return made.load(); })).default; } catch (e) { return cant(e); }
    // What only a server has, such as its secret settings, may be missing here. Then only that one rule can't be tried.
    try { onServer = await bundleFor(file, "server"); server = (await onServer.load()).default; } catch (e) { noServer = `its server copy can't be loaded: ${String((e as Error)?.message ?? e).split("\n")[0]!.slice(0, 200)}`; }
    if (mine.view?.constructor?.name === "AsyncFunction") return none("it is a Server Component, which has no life in the browser. Give the contract to the client component inside it");
    const life = mine.contract.life as Life<any>, out: LifeResult[] = [];
    // What each rule asked about, whether that was ever there, which acts were done, and which parts of the rules ran.
    const askedFor = new Map<string, Map<string, boolean>>(), pages = new Set<string>(), did = new Set<string>(), never = new Map<string, string>(), ran = (globalThis.__antt_ran = new Set<string>());
    const except = new Map(Object.entries(life.except ?? {}));
    const promises = [...(Object.keys(lifeRules) as LifeRule[]).filter(r => !except.has(r) && (r !== "hidden" || React.Activity)).map(r => lifeRules[r]), ...Object.keys(life.keeps ?? {}), ...Object.keys(life.calls ?? {})];
    for (const [start, props] of Object.entries(life.starts)) {
      const bad = new Map<string, { acts: string[]; why: string }>();
      let runs = 0;
      const breaks = (promise: string, acts: string[], why: string) => { const old = bad.get(promise); if (promises.includes(promise) && (!old || acts.length < old.acts.length)) bad.set(promise, { acts, why }); };
      let html = "";
      if (server) try { html = drawn(() => Server.renderToString(React.createElement(server.view, silent(props)))); } catch (e) { breaks(lifeRules.server, [], `drawing it on a server throws: ${(e as Error).message}`); }
      const once = async (path: string[], how: { strict?: boolean; hide?: boolean; hydrate?: boolean } = {}): Promise<{ done: boolean; log: Log; html: string } | null> => {
        runs++;
        const w = world(JSDOM, early), log: Log = [], errors: string[] = [], old = console.error;
        w.next.note = (name, args) => { log.push({ name, args }); };
        lost = [];
        // Answers that come between acts are fine. React only means that a test may have looked too soon.
        console.error = (...a: unknown[]) => { const said = format(a); if (!/not wrapped in act\(|not configured to support act/.test(said)) errors.push(said); };
        let root: any, done = true, last = "";
        try {
          const view = (await made.load()).default.view, host = w.document.getElementById("root")!, wrap = (p: any, mode?: string) => {
            let el = React.createElement(view, p);
            if (React.Activity && mode) el = React.createElement(React.Activity, { mode }, el);
            return how.strict ? React.createElement(React.StrictMode, null, el) : el;
          };
          let now = watched(props, log);
          const mode = how.hide && React.Activity ? "visible" : undefined, problem = (e: unknown) => { const m = (e as Error)?.message ?? String(e); if (!waitsForServer.test(m)) errors.push(m); };
          if (how.hydrate) { host.innerHTML = html; await act(() => { root = ReactDOM.hydrateRoot(host, wrap(now), { onRecoverableError: problem, onUncaughtError: problem }); }); if (errors.length) { breaks(lifeRules.server, [], first(errors)); return null; } }
          else { root = ReactDOM.createRoot(host, { onUncaughtError: problem, onRecoverableError: problem }); await act(() => root.render(wrap(now, mode))); }
          // Nobody is quicker than a few hundredths of a second, so what a component puts off for a moment has happened by the next act.
          const answers = () => new Promise(r => setImmediate(r));
          // One timer at a time, with whatever it leads to, since a popup may wait for a frame, then an animation, then a frame.
          const wait = async (ms: number) => { const end = w.now() + ms; for (let n = 0; n < 1000 && w.isDue(end); n++) await act(async () => { w.tick(end); await answers(); }); w.pass(0, end); };
          const settle = async () => { await act(async () => { await answers(); }); await wait(20); };
          const look = (so: string[], hadFocus: { e: Element; name: string } | null) => {
            errors.push(...lost.splice(0));
            if (pages.size < 600) pages.add(w.document.body.innerHTML);
            for (const [k, why] of inspect(w.document, hadFocus)) breaks(lifeRules[k], so, why);
            if (errors.length) { breaks(lifeRules.errors, so, first(errors)); return false; }
            // Strict Mode and hiding have rules of their own. What someone promised is about the component as it is used.
            if (how.strict || how.hide) return true;
            for (const [k, rule] of Object.entries(life.keeps ?? {})) { const page = pageOf(w.document, (p, there) => { const seen = askedFor.get(k) ?? askedFor.set(k, new Map()).get(k)!; seen.set(p, there || seen.get(p) === true); }); let ok: unknown; try { ok = rule(page, so, start); } catch (e) { ok = null; breaks(k, so, `the rule itself throws: ${(e as Error).message}`); } if (ok === false) breaks(k, so, `the page is then ${short(host.innerHTML)}`); }
            for (const [k, rule] of Object.entries(life.calls ?? {})) if (rule(log, start) !== true) breaks(k, so, `it had called ${log.map(c => `${c.name}(${c.args.map(shown).join(", ").slice(0, 60)})`).join(", ") || "nothing"}`);
            return true;
          };
          await settle();
          if (!look([], null)) return null;
          for (const [i, name] of path.entries()) {
            const what = life.acts![name]!, had = () => w.lastFocus() ?? null, so = path.slice(0, i + 1);
            try {
              if (typeof what === "function") {
                // A wait needs React to finish in between, so from the first one on, what is asked of the person is done in order afterwards.
                const later: (() => void | Promise<void>)[] = [];
                what(personOf(w, (f, ms) => { const go = ms === undefined ? () => { let e: unknown, threw = false; void act(() => { try { f(); } catch (x) { threw = true; e = x; } }); if (threw) throw e; } : () => wait(ms); if (later.length || ms !== undefined) later.push(go); else void go(); }));
                for (const go of later) await go();
                did.add(name);
              }
              else { now = { ...now, ...watched(what.props, log) }; await act(() => root.render(wrap(now, mode))); }
            } catch (e) { if (e instanceof CantAct) { never.set(name, e.message); done = false; break; } errors.push((e as Error).message); }
            if (how.hide && React.Activity) { await act(async () => { await answers(); }); const before = host.innerHTML; await act(() => root.render(wrap(now, "hidden"))); await act(() => root.render(wrap(now, "visible"))); if (plain(host.innerHTML) !== plain(before)) breaks(lifeRules.hidden, so, `it was ${short(before)}, and came back as ${short(host.innerHTML)}`); }
            await settle();
            if (!look(so, how.hide ? null : nameFocus(had()))) return null;
          }
          last = host.innerHTML;
        } catch (e) { breaks(lifeRules.errors, path, (e as Error).message); return null; } finally {
          try { if (root) { await act(() => root.unmount()); await act(() => w.pass(1_000)); } const left = w.left(); if (left) breaks(lifeRules.leftovers, path, left); } catch { /* It already failed above. */ }
          console.error = old; w.close();
        }
        return { done, log, html: last };
      };
      if (html) await once([], { hydrate: true });
      const names = Object.keys(life.acts ?? {});
      let front: string[][] = [[]], all = true, whole = 0, tried = 0, of = 0;
      for (let d = 0; d <= (names.length ? DEPTH : 0) && front.length; d++) {
        const next: string[][] = [];
        tried = 0; of = front.length;
        for (const path of front) {
          // Every order of two is always tried, however many acts there are.
          if (runs >= MAX_RUNS && d > 2) { all = false; break; }
          tried++;
          const r = await once(path);
          if (!r?.done) continue;
          if (d < 2) {
            const twice = await once(path, { strict: true });
            const calls = (l: Log) => l.filter(c => /^on[A-Z]/.test(c.name)).map(c => `${c.name}(${c.args.map(shown).join(", ")})`);
            if (twice && calls(twice.log).join("\n") !== calls(r.log).join("\n")) breaks(lifeRules.twice, path, `in StrictMode it calls ${calls(twice.log).join(", ").slice(0, 160) || "nothing"}. Without it, it calls ${calls(r.log).join(", ").slice(0, 160) || "nothing"}`);
            else if (twice && plain(twice.html) !== plain(r.html)) breaks(lifeRules.twice, path, `in StrictMode the page is ${short(twice.html)}. Without it, it is ${short(r.html)}`);
            await once(path.length ? path : [], { hide: true });
          }
          for (const n of names) next.push([...path, n]);
        }
        if (all) whole = d;
        front = next;
      }
      for (const p of promises) { const b = bad.get(p); if (noServer && p === lifeRules.server) { out.push({ file, line, start, promise: p, status: "not checked", runs: 0, why: noServer }); continue; } out.push({ file, line, start, promise: p, status: b ? "broken" : "checked", runs, ...(b ? { acts: b.acts, why: b.why } : all ? {} : { why: `every order of ${whole} acts was tried, and ${tried.toLocaleString("en-US")} of the ${of.toLocaleString("en-US")} orders of ${whole + 1}. With fewer acts in one contract, all of them fit` }) }); }
    }
    // A rule that held only because its case never came up isn't kept. It wasn't tried.
    const unmet = new Map(neverRan(regionsOf(parse(file, readFileSync(file, "utf8"))).filter(r => r.owner === "life"), ran).map((r): [string, string] => [r.rule, sayUnmet(r)]).reverse());
    // A rule may ask only when a part has just gone, so every page that was seen is searched, and not only the ones it asked about.
    const ever = new Set<string>(), all = new Set([...askedFor.values()].flatMap(m => [...m].filter(([, there]) => !there).map(([p]) => p)));
    if (all.size) { const d = new JSDOM("<!doctype html><body></body>").window.document; for (const html of pages) { d.body.innerHTML = html; for (const p of all) if (findParts(d, p).length) { ever.add(p); all.delete(p); } if (!all.size) break; } }
    for (const [rule, parts] of askedFor) { const gone = [...parts].filter(([p, there]) => !there && !ever.has(p)).map(([p]) => p); if (gone.length) unmet.set(rule, `it asks about ${gone.map(p => `"${p}"`).join(" and ")}, and that was never on the page. If it should never be there, say page.absent(${JSON.stringify(gone[0])})`); }
    const open = (promise: string, why: string): LifeResult => ({ file, line, start: "", promise, status: "not checked", runs: 0, why });
    for (const [rule, why] of unmet) if (out.some(r => r.promise === rule) && !out.some(r => r.promise === rule && r.status === "broken")) { for (const r of out.filter(r => r.promise === rule)) out.splice(out.indexOf(r), 1); out.push(open(rule, why)); }
    for (const [name, part] of never) if (!did.has(name)) out.push(open(`the act ${name}`, `it could never be done: "${part}" was never there, or was always disabled or covered`));
    return out;
  } finally { globalThis.__antt_ran = undefined; process.off("unhandledRejection", stray); made.done(); onServer?.done(); }
}

class CantAct extends Error {}
/** What is drawn on a server here can't wait for a part that loads later. A real server can. */
const waitsForServer = /did not finish this Suspense boundary|does not support Suspense|switched to client rendering because the server rendering (errored|aborted)/i;
async function inPage<T>(JSDOM: any, use: (w: World) => Promise<T>): Promise<T> { const w = world(JSDOM); try { return await use(w); } finally { w.close(); } }
/** Whether a file of components can be loaded on a page, with its packages. It draws nothing. */
export async function loads(file: string): Promise<{ ok: boolean; why?: string }> {
  let made: Loaded | undefined;
  try { const { JSDOM } = need(file, "jsdom"); made = await bundleFor(file, "page"); await inPage(JSDOM, () => made!.load()); return { ok: true }; } catch (e) { return { ok: false, why: String((e as Error)?.message ?? e).split("\n").slice(0, 3).join(" ").slice(0, 300) }; } finally { made?.done(); }
}
const first = (l: string[]) => l[0]!.split("\n")[0]!.slice(0, 220);
const format = (a: unknown[]) => { let i = 1; const s = String(a[0] instanceof Error ? a[0].message : a[0]).replace(/%[sdoO]/g, () => String(a[i++] ?? "")); return s; };
/** Without what may differ and look the same: styles in place, made-up ids, and the order of the attributes. */
const plain = (h: string) => h.replace(/<([\w-]+)((?: [^\s=>"]+="[^"]*")+)/g, (_, tag: string, all: string) => `<${tag}${(all.match(/ [^\s=>"]+="[^"]*"/g) ?? []).sort().join("")}`).replace(/ style="[^"]*"/g, "").replace(/[«_:]?r[\w]+[»_:]/g, "id");
const short = (h: string) => (h.length > 200 ? `${h.slice(0, 200)}…` : h || "empty");
const silent = (p: any) => Object.fromEntries(Object.entries(p).map(([k, v]) => [k, typeof v === "function" && /^on[A-Z]/.test(k) ? () => undefined : v]));
/** Every function in the props is noted each time it is called. */
const watched = (p: any, log: Log) => Object.fromEntries(Object.entries(p).map(([k, v]) => [k, typeof v === "function" ? (...args: unknown[]) => { log.push({ name: k, args }); return (v as (...a: unknown[]) => unknown)(...args); } : v]));

/** Noon, so that it is the same day nearly everywhere. The page opens a second and a half after the server drew it. */
const TODAY = Date.UTC(2026, 0, 1, 12);
const clockAt = (RealDate: DateConstructor, now: () => number) => class extends RealDate { constructor(...a: any[]) { super(...((a.length ? a : [now()]) as [any])); } static override now() { return now(); } };
function drawn<T>(draw: () => T): T { const real = Date; globalThis.Date = clockAt(real, () => TODAY) as DateConstructor; try { return draw(); } finally { globalThis.Date = real; } }

/** What a package listens for from the moment it is loaded. A package loads once, so each later page is given the same listeners. */
interface Listens { on: "window" | "document" | "the body"; type: string; f: any; options: any }

/** A page of its own, with a clock that only moves when it is told to. */
function world(JSDOM: any, early: Listens[] = []) {
  const dom = new JSDOM(`<!doctype html><body><div id="root"></div></body>`, { url: "http://localhost/", pretendToBeVisual: true }), win = dom.window, g = globalThis as any, saved = new Map<string, PropertyDescriptor | undefined>();
  const set = (k: string, value: unknown) => { if (!saved.has(k)) saved.set(k, Object.getOwnPropertyDescriptor(g, k)); Object.defineProperty(g, k, { value, configurable: true, writable: true }); };
  const kinds = Object.getOwnPropertyNames(win).filter(k => /^[A-Z]/.test(k) && !language.has(k) && typeof win[k] === "function" && win[k] !== g[k]);
  for (const k of new Set([...pageNames, ...kinds])) if (win[k] !== undefined) set(k, typeof win[k] === "function" && /^[a-z]/.test(k) ? win[k].bind(win) : k === "window" ? win : win[k]);
  set("IS_REACT_ACT_ENVIRONMENT", true);
  class Watcher { observe() {} unobserve() {} disconnect() {} takeRecords() { return []; } }
  for (const k of ["ResizeObserver", "IntersectionObserver"]) { set(k, Watcher); win[k] = Watcher; }
  if (!win.matchMedia) win.matchMedia = (q: string) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} });
  set("matchMedia", win.matchMedia);
  const next = { note: (_name: string, _args: unknown[]): void => {}, url: "/", tell: new Set<() => void>() };
  set("__ANTT_NEXT__", next);
  for (const k of ["scrollIntoView", "setPointerCapture", "releasePointerCapture", "scrollTo", "animate"]) win.Element.prototype[k] ??= () => undefined;
  win.Element.prototype.hasPointerCapture ??= () => false;

  // What had the focus last, unless the person moved away from it.
  let last: Element | null = null;
  win.document.addEventListener("focusin", (e: Event) => { last = e.target as Element; }, true);
  win.document.addEventListener("focusout", (e: Event) => { const from = e.target as Element; if (from.isConnected && !from.matches(":disabled")) last = null; }, true);

  // Timers, by the time they are due.
  let now = TODAY + 1_500, id = 1;
  const due = new Map<number, { at: number; every: number | null; f: (...a: any[]) => void; args: unknown[] }>(), RealDate = Date;
  const later = (every: boolean) => (f: any, ms = 0, ...args: unknown[]) => { due.set(id, { at: now + Math.max(0, ms), every: every ? Math.max(1, ms) : null, f, args }); return id++; };
  const clock = { setTimeout: later(false), setInterval: later(true), clearTimeout: (n: number) => due.delete(n), clearInterval: (n: number) => due.delete(n), requestAnimationFrame: (f: any) => later(false)(() => f(now), 16), cancelAnimationFrame: (n: number) => due.delete(n) };
  for (const [k, v] of Object.entries(clock)) { set(k, v); win[k] = v; }
  set("Date", clockAt(RealDate, () => now));
  const soonest = (end: number) => [...due].filter(([, t]) => t.at <= end).sort((a, b) => a[1].at - b[1].at)[0];
  const tick = (end: number) => { const [k, t] = soonest(end) ?? []; if (k === undefined || !t) return false; now = Math.max(now, t.at); if (t.every === null) due.delete(k); else t.at += t.every; t.f(...t.args); return true; };
  const pass = (ms: number, end = now + ms) => { for (let n = 0; n < 1000 && tick(end); n++); now = Math.max(now, end); };

  // Some versions of jsdom find elements with a package that listens too.
  // React listens on whatever it draws into, once, and keeps doing so. That is React's, and not the component's.
  const byThePage = (stack = "") => /[\\/](jsdom|@asamuzakjp|nwsapi|react-dom)[\\/]/.test(stack.split("\n")[2] ?? "");
  // Listeners on the page itself outlive a component that forgets them. React keeps one for selectionchange.
  // A package may start listening on first use and share that one listener from then on. The same line adding a second one is a leak.
  const ofPackage = (stack = "") => { const at = stack.split("\n")[2] ?? ""; return /[\\/](packages\.cjs|node_modules[\\/])/.test(at) ? at.trim() : null; };
  const leaks = (l: Map<unknown, string | null>) => { const from = [...l.values()]; return from.filter((f, i) => f === null || from.indexOf(f) !== i).length; };
  const kept = new Map<string, number>(), told = new Map<string, Listens>();
  for (const [name, target] of [["window", win], ["document", win.document], ["the body", win.document.body]] as const) {
    const add = target.addEventListener.bind(target), remove = target.removeEventListener.bind(target), live = new Map<string, Map<unknown, string | null>>(), key = (t: string, o: any) => `${t}${(typeof o === "object" ? o?.capture : o) ? " (capture)" : ""}`, count = (k: string) => kept.set(`${k} on ${name}`, leaks(live.get(k) ?? new Map()));
    for (const l of early) if (l.on === name) add(l.type, l.f, l.options);
    target.addEventListener = (t: string, f: unknown, o: any) => { add(t, f, o); if (f) told.set(`${name} ${key(t, o)} ${told.size}`, { on: name, type: t, f, options: o }); if (!f || o?.once || (t === "selectionchange" && name === "document") || byThePage(new Error().stack)) return; const k = key(t, o); const all = live.get(k) ?? new Map<unknown, string | null>(); if (!all.has(f)) all.set(f, ofPackage(new Error().stack)); live.set(k, all); count(k); o?.signal?.addEventListener("abort", () => { live.get(k)?.delete(f); count(k); }); };
    target.removeEventListener = (t: string, f: unknown, o: any) => { remove(t, f, o); const k = key(t, o); for (const [i, l] of told) if (l.on === name && l.f === f && key(l.type, l.options) === k) told.delete(i); live.get(k)?.delete(f); count(k); };
  }
  return {
    window: win, document: win.document as Document, next, listens: () => [...told.values()], pass, tick, now: () => now, isDue: (end: number) => !!soonest(end), lastFocus: () => last,
    left: () => { const l = [...kept].find(([, n]) => n > 0), t = [...due.values()].find(t => t.every !== null); return l ? `a listener for ${l[0]} is still there after it is gone` : t ? "an interval is still running after it is gone" : null; },
    close: () => { for (const [k, d] of saved) if (d) Object.defineProperty(g, k, d); else delete g[k]; win.close(); },
  };
}
type World = ReturnType<typeof world>;

const named = (e: Element) => { const by = e.getAttribute("aria-labelledby"), d = e.ownerDocument; return (e.getAttribute("aria-label") ?? (by ? by.split(/\s+/).map(i => d.getElementById(i)?.textContent ?? "").join(" ") : null) ?? (e as HTMLInputElement).labels?.[0]?.textContent ?? (/^(BUTTON|A|SUMMARY|OPTION|LABEL)$/.test(e.tagName) || /^(button|link|option|tab|menuitem|menuitemradio|menuitemcheckbox|switch|checkbox|radio|treeitem)$/.test(e.getAttribute("role") ?? "") ? e.textContent : null) ?? e.getAttribute("placeholder") ?? "").trim(); };
export function findParts(d: Document, part: string): Element[] {
  if (/^[#.[]/.test(part)) return [...d.querySelectorAll(part)];
  const q = JSON.stringify(part), own = [...d.querySelectorAll(`[data-part=${q}]`)];
  if (own.length) return own;
  const test = [...d.querySelectorAll(`[data-testid=${q}]`)];
  return test.length ? test : [...d.body.querySelectorAll("button,a,input,textarea,select,summary,[role],[aria-label],[tabindex]")].filter(e => named(e) === part);
}
const nameFocus = (a: Element | null): { e: Element; name: string } | null => (a ? { e: a, name: a.getAttribute("data-part") ?? (named(a).slice(0, 40) || a.tagName.toLowerCase()) } : null);
const pageOf = (d: Document, asked: (part: string, there: boolean) => void = () => {}): Page => {
  const all = (p: string) => { const l = findParts(d, p); asked(p, l.length > 0); return l; }, one = (p: string) => all(p)[0];
  return { absent: p => !findParts(d, p).length, has: p => !!one(p), count: p => all(p).length, text: p => one(p)?.textContent ?? "", texts: p => all(p).map(e => e.textContent ?? ""), checked: p => { const e = one(p) as HTMLInputElement | undefined, said = e?.getAttribute("aria-checked"); return e?.indeterminate || said === "mixed" ? "mixed" : e?.checked === true || said === "true"; }, disabled: p => { const e = one(p); return !!e && (e.matches(":disabled") || e.getAttribute("aria-disabled") === "true"); }, value: p => String((one(p) as HTMLInputElement | undefined)?.value ?? ""), attr: (p, n) => one(p)?.getAttribute(n) ?? null, focused: p => { const e = one(p), a = d.activeElement; return !!e && !!a && (e === a || e.contains(a)); } };
};
/** Whether a pointer can get to it: not under something that blocks the page, as an open dialog does. */
function reachable(e: Element): boolean {
  if (e.closest("[inert]")) return false;
  for (let p: Element | null = e; p; p = p.parentElement) { const v = (p as HTMLElement).style?.pointerEvents; if (v) { if (v === "none") return false; break; } }
  const hidden = e.closest("[aria-hidden=true]");
  return !hidden || ![...e.ownerDocument.querySelectorAll("[role=dialog],[role=alertdialog],[role=menu],[role=listbox]")].some(o => !hidden.contains(o));
}
/** Each thing a person does is finished, with what React draws for it, before the next one starts. */
function personOf(w: World, step: (f: () => void, ms?: number) => void): Person {
  const does = person(w);
  return Object.fromEntries(Object.entries(does).map(([k, f]) => [k, (...a: unknown[]) => {
    if (k === "wait") return step(() => {}, Number(a[0]));
    step(() => { (f as (...a: unknown[]) => void)(...a); });
  }])) as unknown as Person;
}
function person(w: World): Person {
  const d = w.document, win = w.window, at = (p: string) => { const e = findParts(d, p)[0] as HTMLElement | undefined; if (!e) throw new CantAct(p); return e; };
  const off = (e: Element) => (e as HTMLButtonElement).disabled === true || !!e.closest("fieldset[disabled]");
  const mouse = (e: Element, type: string) => { const C = /^pointer/.test(type) ? win.PointerEvent ?? win.MouseEvent : win.MouseEvent; return e.dispatchEvent(new C(type, { bubbles: !/enter|leave/.test(type), cancelable: true, composed: true, button: 0, pointerId: 1, pointerType: "mouse", isPrimary: true, view: win })); };
  const focusable = (e: Element | null): HTMLElement | null => (!e ? null : e.matches("button,a[href],input,textarea,select,summary,[tabindex],[contenteditable]") && !off(e) ? (e as HTMLElement) : focusable(e.parentElement));
  const setText = (e: HTMLInputElement, v: string, how = "insertText") => { Object.getOwnPropertyDescriptor(e.tagName === "TEXTAREA" ? win.HTMLTextAreaElement.prototype : win.HTMLInputElement.prototype, "value")!.set!.call(e, v); e.dispatchEvent(new win.InputEvent("input", { bubbles: true, inputType: how, data: how === "insertText" ? v.at(-1) ?? null : null })); };
  return {
    press(p) { const e = at(p); if (off(e) || !reachable(e)) throw new CantAct(p); mouse(e, "pointerdown"); if (mouse(e, "mousedown")) { const f = focusable(e); if (f) f.focus(); else (d.activeElement as HTMLElement | null)?.blur?.(); } mouse(e, "pointerup"); mouse(e, "mouseup"); if (e.isConnected) mouse(e, "click"); },
    type(p, text) { const e = at(p) as HTMLInputElement; if (off(e) || e.readOnly) throw new CantAct(p); e.focus(); if (e.value) setText(e, "", "deleteContentBackward"); for (const c of text) setText(e, e.value + c); },
    paste(p, text) { const e = at(p) as HTMLInputElement; if (off(e) || e.readOnly) throw new CantAct(p); e.focus(); const E = win.ClipboardEvent ?? win.Event, paste = new E("paste", { bubbles: true, cancelable: true }); Object.defineProperty(paste, "clipboardData", { value: { getData: () => text, types: ["text/plain"], files: [], items: [] } }); if (e.dispatchEvent(paste)) setText(e, e.value + text, "insertFromPaste"); },
    key(key, how = {}) {
      const e = (d.activeElement ?? d.body) as HTMLElement, code = key === " " ? "Space" : /^[a-z]$/i.test(key) ? `Key${key.toUpperCase()}` : key;
      const send = (type: string) => e.dispatchEvent(new win.KeyboardEvent(type, { key, code, bubbles: true, cancelable: true, composed: true, shiftKey: !!how.shift, ctrlKey: !!how.ctrl, altKey: !!how.alt, metaKey: !!how.meta, isComposing: !!how.composing, repeat: !!how.held, ...(how.composing ? { keyCode: 229 } : {}) }));
      const go = send("keydown");
      if (go && key === "Tab") { const all = [...d.querySelectorAll<HTMLElement>("button,a[href],input,textarea,select,summary,[tabindex],[contenteditable]")].filter(x => x.tabIndex >= 0 && !off(x)), i = all.indexOf(e); (all[(i + (how.shift ? -1 : 1) + all.length) % all.length] ?? d.body).focus(); }
      if (go && key === "Enter" && !how.composing) { if (/^(BUTTON|A|SUMMARY)$/.test(e.tagName)) e.click(); else if (e.tagName === "INPUT") (e as HTMLInputElement).form?.requestSubmit(); }
      send("keyup");
      if (go && key === " " && (e.tagName === "BUTTON" || (e.tagName === "INPUT" && /^(checkbox|radio)$/.test((e as HTMLInputElement).type)))) e.click();
    },
    focus(p) { at(p).focus(); },
    hover(p) { const e = at(p); for (const t of ["pointerover", "pointerenter", "mouseover", "mouseenter", "pointermove", "mousemove"]) mouse(e, t); },
    wait() { /* Time passes in `personOf`, with React in between. */ },
  };
}
/** The rules that need nothing written. */
function* inspect(d: Document, hadFocus: { e: Element; name: string } | null): Iterable<[LifeRule, string]> {
  const seen = new Map<string, number>();
  for (const e of d.querySelectorAll("[id]")) seen.set(e.id, (seen.get(e.id) ?? 0) + 1);
  const twice = [...seen].find(([, n]) => n > 1);
  if (twice) yield ["ids", `${twice[1]} elements have the id "${twice[0]}"`];
  for (const a of ["aria-labelledby", "aria-describedby", "aria-activedescendant", "aria-errormessage"]) for (const e of d.querySelectorAll(`[${a}]`)) for (const id of e.getAttribute(a)!.split(/\s+/).filter(Boolean)) if (!d.getElementById(id)) { yield ["references", `${a} names "${id}", and nothing on the page has that id`]; return; }
  // A browser may take the focus off what is disabled a moment later. It is lost either way.
  const now = d.activeElement && d.activeElement !== d.body ? d.activeElement : hadFocus?.e.isConnected ? hadFocus.e : null;
  if (now?.matches(":disabled")) yield ["focus", `"${nameFocus(now)!.name}" had the focus and is now disabled, so no key does anything. Someone using a keyboard is stuck`];
  if (hadFocus && !hadFocus.e.isConnected && (!d.activeElement || d.activeElement === d.body)) yield ["focus", `"${hadFocus.name}" had the focus, and now nothing does. Someone using a keyboard starts again at the top`];
}
/** The same results as every other promise, for the report. */
export const lifeOutcomes = (r: LifeResult[]): Outcome[] => r.map(x => ({
  file: x.file, line: x.line, promise: x.promise, about: `${basename(x.file).replace(/\.contract\.tsx?$/, "")}${x.start ? ` from "${x.start}"` : ""}`,
  status: x.status, cases: x.runs, all: !(x.status === "checked" && x.why), ...(x.why ? { why: `${x.acts ? `after ${x.acts.join(", ") || "it is first drawn"}: ` : ""}${x.why}` } : {}),
}));
