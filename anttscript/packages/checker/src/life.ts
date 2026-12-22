// Puts one component on a page and uses it, in every short order of acts. The
// page is jsdom, so this needs no browser and knows nothing about size, color
// or touch. Some rules hold for every component, with nothing written.
import { readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { basename, dirname, join } from "node:path";
import { pathToFileURL } from "node:url";
import * as esbuild from "esbuild";
import ts from "ts-ast";
import type { Life, LifeRule, Page, Person } from "anttscript";
import type { Outcome } from "./behavior.ts";
import { recorderPath, workFolder } from "./paths.ts";
import { lineOf, parse } from "./source.ts";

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
async function bundle(file: string): Promise<{ load(): Promise<any>; done(): void }> {
  const dir = workFolder(file), empty = { contents: "export default new Proxy({}, { get: (_t, k) => (typeof k === 'string' && k !== '__esModule' ? k : undefined) });", loader: "js" as const };
  const built = await esbuild.build({
    entryPoints: [file], bundle: true, format: "esm", platform: "node", target: "node22", write: false, logLevel: "silent", packages: "external", jsx: "automatic", jsxDev: false, conditions: ["development"], outfile: join(dir, "run.mjs"),
    loader: { ".svg": "text", ".png": "text", ".jpg": "text", ".gif": "text", ".webp": "text", ".woff2": "text" }, define: { "process.env.NODE_ENV": '"development"' },
    plugins: [{ name: "antt", setup(b) {
      b.onResolve({ filter: /^anttscript$/ }, () => ({ path: recorderPath }));
      b.onResolve({ filter: /\.(css|scss|sass|less)$/ }, a => ({ path: a.path, namespace: "style" }));
      b.onLoad({ filter: /.*/, namespace: "style" }, () => empty);
    } }],
  });
  let n = 0;
  return {
    // A fresh copy each time, so that what one keeps between runs can't reach another.
    async load() { const at = join(dir, `run-${n++}.mjs`); writeFileSync(at, built.outputFiles[0]!.text); return (await import(pathToFileURL(at).href)).default; },
    done() { rmSync(dir, { recursive: true, force: true }); },
  };
}

type Log = { name: string; args: unknown[] }[];
const shown = (v: unknown) => { try { return JSON.stringify(v, (_k, x) => (typeof x === "function" ? "a function" : x && typeof x === "object" && ("nativeEvent" in x || "ownerDocument" in x) ? "a page object" : x)) ?? "undefined"; } catch { return "something"; } };
/** The things a page has that Node doesn't, for as long as `use` runs. */
const pageNames = ["window", "document", "navigator", "HTMLElement", "Element", "Node", "Event", "CustomEvent", "MouseEvent", "KeyboardEvent", "InputEvent", "FocusEvent", "PointerEvent", "HTMLInputElement", "HTMLTextAreaElement", "HTMLSelectElement", "HTMLButtonElement", "HTMLFormElement", "HTMLAnchorElement", "HTMLDivElement", "HTMLSpanElement", "HTMLIFrameElement", "SVGElement", "ShadowRoot", "DocumentFragment", "NodeFilter", "MutationObserver", "getComputedStyle", "localStorage", "sessionStorage", "location", "history", "CSS", "DOMParser", "Range", "getSelection", "FormData"];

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

  const made = await bundle(file);
  // A promise that fails with nobody waiting belongs to the run it happened in, and must not end the check.
  let lost: string[] = [];
  const stray = (e: unknown) => { lost.push(`a promise failed and nothing handled it: ${(e as Error)?.message ?? e}`); };
  process.on("unhandledRejection", stray);
  try {
    // One copy runs where there is no page, as it would on a server.
    const server = await made.load(), life = server.contract.life as Life<any>, out: LifeResult[] = [];
    const except = new Map(Object.entries(life.except ?? {}));
    const promises = [...(Object.keys(lifeRules) as LifeRule[]).filter(r => !except.has(r) && (r !== "hidden" || React.Activity)).map(r => lifeRules[r]), ...Object.keys(life.keeps ?? {}), ...Object.keys(life.calls ?? {})];
    for (const [start, props] of Object.entries(life.starts)) {
      const bad = new Map<string, { acts: string[]; why: string }>();
      let runs = 0;
      const breaks = (promise: string, acts: string[], why: string) => { const old = bad.get(promise); if (promises.includes(promise) && (!old || acts.length < old.acts.length)) bad.set(promise, { acts, why }); };
      let html = "";
      try { html = Server.renderToString(React.createElement(server.view, silent(props))); } catch (e) { breaks(lifeRules.server, [], `drawing it on a server throws: ${(e as Error).message}`); }
      const once = async (path: string[], how: { strict?: boolean; hide?: boolean; hydrate?: boolean } = {}): Promise<{ done: boolean; log: Log; html: string } | null> => {
        runs++;
        const w = world(JSDOM), log: Log = [], errors: string[] = [], old = console.error;
        lost = [];
        // Answers that come between acts are fine. React only means that a test may have looked too soon.
        console.error = (...a: unknown[]) => { const said = format(a); if (!/not wrapped in act\(|not configured to support act/.test(said)) errors.push(said); };
        let root: any, done = true, last = "";
        try {
          const view = (await made.load()).view, host = w.document.getElementById("root")!, wrap = (p: any, mode?: string) => {
            let el = React.createElement(view, p);
            if (React.Activity && mode) el = React.createElement(React.Activity, { mode }, el);
            return how.strict ? React.createElement(React.StrictMode, null, el) : el;
          };
          let now = watched(props, log);
          const mode = how.hide && React.Activity ? "visible" : undefined, problem = (e: unknown) => errors.push((e as Error)?.message ?? String(e));
          if (how.hydrate) { host.innerHTML = html; await act(() => { root = ReactDOM.hydrateRoot(host, wrap(now), { onRecoverableError: problem, onUncaughtError: problem }); }); if (errors.length) { breaks(lifeRules.server, [], first(errors)); return null; } }
          else { root = ReactDOM.createRoot(host, { onUncaughtError: problem, onRecoverableError: problem }); await act(() => root.render(wrap(now, mode))); }
          const settle = () => act(async () => { await new Promise(r => setImmediate(r)); });
          const look = (so: string[], hadFocus: { e: Element; name: string } | null) => {
            errors.push(...lost.splice(0));
            for (const [k, why] of inspect(w.document, hadFocus)) breaks(lifeRules[k], so, why);
            if (errors.length) { breaks(lifeRules.errors, so, first(errors)); return false; }
            const page = pageOf(w.document);
            for (const [k, rule] of Object.entries(life.keeps ?? {})) { let ok: unknown; try { ok = rule(page, so); } catch (e) { ok = null; breaks(k, so, `the rule itself throws: ${(e as Error).message}`); } if (ok === false) breaks(k, so, `the page is then ${short(host.innerHTML)}`); }
            for (const [k, rule] of Object.entries(life.calls ?? {})) if (rule(log) !== true) breaks(k, so, `it had called ${log.map(c => `${c.name}(${c.args.map(shown).join(", ").slice(0, 60)})`).join(", ") || "nothing"}`);
            return true;
          };
          await settle();
          if (!look([], null)) return null;
          for (const [i, name] of path.entries()) {
            const what = life.acts![name]!, had = () => w.lastFocus() ?? null, so = path.slice(0, i + 1);
            try {
              if (typeof what === "function") await act(async () => { what(personOf(w)); });
              else { now = { ...now, ...watched(what.props, log) }; await act(() => root.render(wrap(now, mode))); }
            } catch (e) { if (e instanceof CantAct) { done = false; break; } errors.push((e as Error).message); }
            if (how.hide && React.Activity) { const before = host.innerHTML; await act(() => root.render(wrap(now, "hidden"))); await act(() => root.render(wrap(now, "visible"))); if (plain(host.innerHTML) !== plain(before)) breaks(lifeRules.hidden, so, `it was ${short(before)}, and came back as ${short(host.innerHTML)}`); }
            await settle();
            if (!look(so, how.hide ? null : nameFocus(had()))) return null;
          }
          last = host.innerHTML;
        } catch (e) { breaks(lifeRules.errors, path, (e as Error).message); return null; } finally {
          try { if (root) await act(() => root.unmount()); const left = w.left(); if (left) breaks(lifeRules.leftovers, path, left); } catch { /* It already failed above. */ }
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
      for (const p of promises) { const b = bad.get(p); out.push({ file, line, start, promise: p, status: b ? "broken" : "checked", runs, ...(b ? { acts: b.acts, why: b.why } : all ? {} : { why: `every order of ${whole} acts was tried, and ${tried.toLocaleString("en-US")} of the ${of.toLocaleString("en-US")} orders of ${whole + 1}. With fewer acts in one contract, all of them fit` }) }); }
    }
    return out;
  } finally { process.off("unhandledRejection", stray); made.done(); }
}

class CantAct extends Error {}
const first = (l: string[]) => l[0]!.split("\n")[0]!.slice(0, 220);
const format = (a: unknown[]) => { let i = 1; const s = String(a[0] instanceof Error ? a[0].message : a[0]).replace(/%[sdoO]/g, () => String(a[i++] ?? "")); return s; };
const plain = (h: string) => h.replace(/ style="[^"]*"/g, "").replace(/[«_:]?r[\w]+[»_:]/g, "id");
const short = (h: string) => (h.length > 200 ? `${h.slice(0, 200)}…` : h || "empty");
const silent = (p: any) => Object.fromEntries(Object.entries(p).map(([k, v]) => [k, typeof v === "function" && /^on[A-Z]/.test(k) ? () => undefined : v]));
/** Every function in the props is noted each time it is called. */
const watched = (p: any, log: Log) => Object.fromEntries(Object.entries(p).map(([k, v]) => [k, typeof v === "function" ? (...args: unknown[]) => { log.push({ name: k, args }); return (v as (...a: unknown[]) => unknown)(...args); } : v]));

/** A page of its own, with a clock that only moves when it is told to. */
function world(JSDOM: any) {
  const dom = new JSDOM(`<!doctype html><body><div id="root"></div></body>`, { url: "http://localhost/", pretendToBeVisual: true }), win = dom.window, g = globalThis as any, saved = new Map<string, PropertyDescriptor | undefined>();
  const set = (k: string, value: unknown) => { if (!saved.has(k)) saved.set(k, Object.getOwnPropertyDescriptor(g, k)); Object.defineProperty(g, k, { value, configurable: true, writable: true }); };
  for (const k of pageNames) if (win[k] !== undefined) set(k, typeof win[k] === "function" && /^[a-z]/.test(k) ? win[k].bind(win) : k === "window" ? win : win[k]);
  set("IS_REACT_ACT_ENVIRONMENT", true);
  class Watcher { observe() {} unobserve() {} disconnect() {} takeRecords() { return []; } }
  for (const k of ["ResizeObserver", "IntersectionObserver"]) { set(k, Watcher); win[k] = Watcher; }
  if (!win.matchMedia) win.matchMedia = (q: string) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} });
  set("matchMedia", win.matchMedia);
  for (const k of ["scrollIntoView", "setPointerCapture", "releasePointerCapture", "scrollTo", "animate"]) win.Element.prototype[k] ??= () => undefined;
  win.Element.prototype.hasPointerCapture ??= () => false;

  // What had the focus last, unless the person moved away from it.
  let last: Element | null = null;
  win.document.addEventListener("focusin", (e: Event) => { last = e.target as Element; }, true);
  win.document.addEventListener("focusout", (e: Event) => { if ((e.target as Element).isConnected) last = null; }, true);

  // Timers, by the time they are due.
  let now = Date.UTC(2026, 0, 1), id = 1;
  const due = new Map<number, { at: number; every: number | null; f: (...a: any[]) => void; args: unknown[] }>(), RealDate = Date;
  const later = (every: boolean) => (f: any, ms = 0, ...args: unknown[]) => { due.set(id, { at: now + Math.max(0, ms), every: every ? Math.max(1, ms) : null, f, args }); return id++; };
  const clock = { setTimeout: later(false), setInterval: later(true), clearTimeout: (n: number) => due.delete(n), clearInterval: (n: number) => due.delete(n), requestAnimationFrame: (f: any) => later(false)(() => f(now), 16), cancelAnimationFrame: (n: number) => due.delete(n) };
  for (const [k, v] of Object.entries(clock)) { set(k, v); win[k] = v; }
  set("Date", class extends RealDate { constructor(...a: any[]) { super(...((a.length ? a : [now]) as [any])); } static override now() { return now; } });
  const pass = (ms: number) => { const end = now + ms; for (let n = 0; n < 1000; n++) { const [k, t] = [...due].filter(([, t]) => t.at <= end).sort((a, b) => a[1].at - b[1].at)[0] ?? []; if (k === undefined || !t) break; now = Math.max(now, t.at); if (t.every === null) due.delete(k); else t.at += t.every; t.f(...t.args); } now = end; };

  // Some versions of jsdom find elements with a package that listens too.
  const byThePage = (stack = "") => /[\\/](jsdom|@asamuzakjp|nwsapi)[\\/]/.test(stack.split("\n")[2] ?? "");
  // Listeners on the page itself outlive a component that forgets them. React keeps one for selectionchange.
  const kept = new Map<string, number>();
  for (const [name, target] of [["window", win], ["document", win.document], ["the body", win.document.body]] as const) {
    const add = target.addEventListener.bind(target), remove = target.removeEventListener.bind(target), live = new Map<string, Set<unknown>>(), key = (t: string, o: any) => `${t}${(typeof o === "object" ? o?.capture : o) ? " (capture)" : ""}`, count = (k: string) => kept.set(`${k} on ${name}`, live.get(k)?.size ?? 0);
    target.addEventListener = (t: string, f: unknown, o: any) => { add(t, f, o); if (!f || o?.once || (t === "selectionchange" && name === "document") || byThePage(new Error().stack)) return; const k = key(t, o); live.set(k, (live.get(k) ?? new Set()).add(f)); count(k); o?.signal?.addEventListener("abort", () => { live.get(k)?.delete(f); count(k); }); };
    target.removeEventListener = (t: string, f: unknown, o: any) => { remove(t, f, o); const k = key(t, o); live.get(k)?.delete(f); count(k); };
  }
  return {
    window: win, document: win.document as Document, pass, lastFocus: () => last,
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
const pageOf = (d: Document): Page => {
  const one = (p: string) => findParts(d, p)[0];
  return { has: p => !!one(p), count: p => findParts(d, p).length, text: p => one(p)?.textContent ?? "", texts: p => findParts(d, p).map(e => e.textContent ?? ""), checked: p => { const e = one(p) as HTMLInputElement | undefined, said = e?.getAttribute("aria-checked"); return e?.indeterminate || said === "mixed" ? "mixed" : e?.checked === true || said === "true"; }, disabled: p => { const e = one(p); return !!e && (e.matches(":disabled") || e.getAttribute("aria-disabled") === "true"); }, value: p => String((one(p) as HTMLInputElement | undefined)?.value ?? ""), attr: (p, n) => one(p)?.getAttribute(n) ?? null, focused: p => { const e = one(p), a = d.activeElement; return !!e && !!a && (e === a || e.contains(a)); } };
};
function personOf(w: World): Person {
  const d = w.document, win = w.window, at = (p: string) => { const e = findParts(d, p)[0] as HTMLElement | undefined; if (!e) throw new CantAct(p); return e; };
  const off = (e: Element) => (e as HTMLButtonElement).disabled === true || !!e.closest("fieldset[disabled]");
  const mouse = (e: Element, type: string) => { const C = /^pointer/.test(type) ? win.PointerEvent ?? win.MouseEvent : win.MouseEvent; return e.dispatchEvent(new C(type, { bubbles: !/enter|leave/.test(type), cancelable: true, composed: true, button: 0, pointerId: 1, pointerType: "mouse", isPrimary: true, view: win })); };
  const focusable = (e: Element | null): HTMLElement | null => (!e ? null : e.matches("button,a[href],input,textarea,select,summary,[tabindex],[contenteditable]") && !off(e) ? (e as HTMLElement) : focusable(e.parentElement));
  const setText = (e: HTMLInputElement, v: string) => { Object.getOwnPropertyDescriptor(e.tagName === "TEXTAREA" ? win.HTMLTextAreaElement.prototype : win.HTMLInputElement.prototype, "value")!.set!.call(e, v); e.dispatchEvent(new win.InputEvent("input", { bubbles: true, data: v.at(-1) ?? null })); };
  return {
    press(p) { const e = at(p); if (off(e)) throw new CantAct(p); mouse(e, "pointerdown"); if (mouse(e, "mousedown")) { const f = focusable(e); if (f) f.focus(); else (d.activeElement as HTMLElement | null)?.blur?.(); } mouse(e, "pointerup"); mouse(e, "mouseup"); if (e.isConnected) mouse(e, "click"); },
    type(p, text) { const e = at(p) as HTMLInputElement; if (off(e) || e.readOnly) throw new CantAct(p); e.focus(); setText(e, ""); for (const c of text) setText(e, e.value + c); },
    paste(p, text) { const e = at(p) as HTMLInputElement; if (off(e) || e.readOnly) throw new CantAct(p); e.focus(); const E = win.ClipboardEvent ?? win.Event, paste = new E("paste", { bubbles: true, cancelable: true }); Object.defineProperty(paste, "clipboardData", { value: { getData: () => text, types: ["text/plain"], files: [], items: [] } }); if (e.dispatchEvent(paste)) setText(e, e.value + text); },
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
    wait(ms) { w.pass(ms); },
  };
}
/** The rules that need nothing written. */
function* inspect(d: Document, hadFocus: { e: Element; name: string } | null): Iterable<[LifeRule, string]> {
  const seen = new Map<string, number>();
  for (const e of d.querySelectorAll("[id]")) seen.set(e.id, (seen.get(e.id) ?? 0) + 1);
  const twice = [...seen].find(([, n]) => n > 1);
  if (twice) yield ["ids", `${twice[1]} elements have the id "${twice[0]}"`];
  for (const a of ["aria-labelledby", "aria-describedby", "aria-activedescendant", "aria-errormessage"]) for (const e of d.querySelectorAll(`[${a}]`)) for (const id of e.getAttribute(a)!.split(/\s+/).filter(Boolean)) if (!d.getElementById(id)) { yield ["references", `${a} names "${id}", and nothing on the page has that id`]; return; }
  const now = d.activeElement;
  if (now && now !== d.body && now.matches(":disabled")) yield ["focus", `"${nameFocus(now)!.name}" has the focus and is now disabled, so no key does anything. Someone using a keyboard is stuck`];
  if (hadFocus && !hadFocus.e.isConnected && (!d.activeElement || d.activeElement === d.body)) yield ["focus", `"${hadFocus.name}" had the focus, and now nothing does. Someone using a keyboard starts again at the top`];
}
/** The same results as every other promise, for the report. */
export const lifeOutcomes = (r: LifeResult[]): Outcome[] => r.map(x => ({
  file: x.file, line: x.line, promise: x.promise, about: `${basename(x.file).replace(/\.contract\.tsx?$/, "")}${x.start ? ` from "${x.start}"` : ""}`,
  status: x.status, cases: x.runs, all: !(x.status === "checked" && x.why), ...(x.why ? { why: `${x.acts ? `after ${x.acts.join(", ") || "it is first drawn"}: ` : ""}${x.why}` } : {}),
}));
