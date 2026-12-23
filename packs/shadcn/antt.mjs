/* eslint-disable */
// @ts-nocheck
// Built from packs/shadcn/run.mjs in github.com/Chibionos/AnTTScript. Apache License 2.0.
// Change it there, not here.

// shadcn/run.mjs
import { fork } from "node:child_process";
import { existsSync as existsSync2, mkdirSync as mkdirSync2, mkdtempSync as mkdtempSync2, readdirSync, readFileSync as readFileSync2, rmSync as rmSync2, writeFileSync as writeFileSync2 } from "node:fs";
import { createRequire as createRequire2 } from "node:module";
import { availableParallelism } from "node:os";
import { basename as basename2, dirname as dirname3, join as join3, relative, resolve as resolve2 } from "node:path";
import { fileURLToPath as fileURLToPath2, pathToFileURL as pathToFileURL2 } from "node:url";
import * as esbuild2 from "esbuild";

// anttscript/packages/checker/src/life.ts
import { readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { basename, dirname as dirname2, join as join2 } from "node:path";
import { pathToFileURL } from "node:url";
import * as esbuild from "esbuild";
import ts2 from "ts-ast";

// anttscript/packages/checker/src/paths.ts
import { existsSync, mkdirSync, mkdtempSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
function workFolder(file) {
  const at = join(dirname(resolve(file)), "run");
  mkdirSync(at, { recursive: true });
  return mkdtempSync(join(at, "r-"));
}
var recorderPath = join(dirname(fileURLToPath(import.meta.url)), "contract.mjs");

// anttscript/packages/checker/src/source.ts
import ts from "ts-ast";
var promiseNames = ["requires", "ensures", "keeps", "law", "ghost", "policy", "contract", "total", "throwsOnlyIf", "decreases", "claim", "assume", "exact", "effects", "calls", "canceled", "order", "equality", "guard"];
var erased = new Set(promiseNames.filter((n) => !["requires", "ghost", "contract"].includes(n)));
var lineOf = (sf, node) => sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1;
var parse = (file, text) => ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, file.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);

// anttscript/packages/checker/src/life.ts
var lifeRules = {
  ids: "no id is used twice",
  references: "every label, description and highlight that ARIA names is on the page",
  focus: "the focus is never lost to the page itself",
  errors: "nothing throws, and React reports no error",
  twice: "it calls the same things when React starts it twice",
  hidden: "hiding it and showing it again changes nothing",
  server: "a server and a browser draw the same first page",
  leftovers: "it leaves no listener or interval behind"
};
var DEPTH = 3;
var MAX_RUNS = 1e3;
function contractParts(file) {
  const sf = parse(file, readFileSync(file, "utf8")), out = /* @__PURE__ */ new Map();
  const visit = (n) => {
    if (ts2.isCallExpression(n) && n.expression.getText(sf) === "contract" && n.arguments[1] && ts2.isObjectLiteralExpression(n.arguments[1])) {
      for (const p of n.arguments[1].properties) if (p.name) out.set(p.name.getText(sf), lineOf(sf, p));
    }
    ts2.forEachChild(n, visit);
  };
  visit(sf);
  return out;
}
var need = (from, name) => createRequire(join2(dirname2(from), "x.js"))(name);
async function bundle(file) {
  const dir = workFolder(file), empty = { contents: "export default new Proxy({}, { get: (_t, k) => (typeof k === 'string' && k !== '__esModule' ? k : undefined) });", loader: "js" };
  const built = await esbuild.build({
    entryPoints: [file],
    bundle: true,
    format: "esm",
    platform: "node",
    target: "node22",
    write: false,
    logLevel: "silent",
    packages: "external",
    jsx: "automatic",
    jsxDev: false,
    conditions: ["development"],
    outfile: join2(dir, "run.mjs"),
    loader: { ".svg": "text", ".png": "text", ".jpg": "text", ".gif": "text", ".webp": "text", ".woff2": "text" },
    define: { "process.env.NODE_ENV": '"development"' },
    plugins: [{ name: "antt", setup(b) {
      b.onResolve({ filter: /^anttscript$/ }, () => ({ path: recorderPath }));
      b.onResolve({ filter: /\.(css|scss|sass|less)$/ }, (a) => ({ path: a.path, namespace: "style" }));
      b.onLoad({ filter: /.*/, namespace: "style" }, () => empty);
    } }]
  });
  let n = 0;
  return {
    // A fresh copy each time, so that what one keeps between runs can't reach another.
    async load() {
      const at = join2(dir, `run-${n++}.mjs`);
      writeFileSync(at, built.outputFiles[0].text);
      return (await import(pathToFileURL(at).href)).default;
    },
    done() {
      rmSync(dir, { recursive: true, force: true });
    }
  };
}
var shown = (v) => {
  try {
    return JSON.stringify(v, (_k, x) => typeof x === "function" ? "a function" : x && typeof x === "object" && ("nativeEvent" in x || "ownerDocument" in x) ? "a page object" : x) ?? "undefined";
  } catch {
    return "something";
  }
};
var pageNames = ["window", "document", "navigator", "HTMLElement", "Element", "Node", "Event", "CustomEvent", "MouseEvent", "KeyboardEvent", "InputEvent", "FocusEvent", "PointerEvent", "HTMLInputElement", "HTMLTextAreaElement", "HTMLSelectElement", "HTMLButtonElement", "HTMLFormElement", "HTMLAnchorElement", "HTMLDivElement", "HTMLSpanElement", "HTMLIFrameElement", "SVGElement", "ShadowRoot", "DocumentFragment", "NodeFilter", "MutationObserver", "getComputedStyle", "localStorage", "sessionStorage", "location", "history", "CSS", "DOMParser", "Range", "getSelection", "FormData"];
async function checkLife(file) {
  const parts = contractParts(file), line = parts.get("life");
  if (!line) return [];
  const none = (why) => [{ file, line, start: "", promise: "life", status: "not checked", runs: 0, why }];
  let React, ReactDOM, Server, JSDOM;
  try {
    React = need(file, "react");
    Server = need(file, "react-dom/server");
  } catch {
    return none("React and react-dom aren't installed here");
  }
  if (Number(String(React.version).split(".")[0]) < 18) return none(`it needs React 18 or newer, and this is ${React.version}`);
  try {
    JSDOM = need(file, "jsdom").JSDOM;
  } catch {
    try {
      JSDOM = createRequire(import.meta.url)("jsdom").JSDOM;
    } catch {
      return none("jsdom isn't installed. Run: npm install --save-dev jsdom");
    }
  }
  let page;
  try {
    page = world(JSDOM);
  } catch (e) {
    return none(process.versions.bun ? "this jsdom doesn't start under Bun. Run it with Node: npx antt check" : `jsdom doesn't start: ${e.message}`);
  }
  try {
    ReactDOM = need(file, "react-dom/client");
  } finally {
    page.close();
  }
  const act = React.act ?? need(file, "react-dom/test-utils").act;
  const made = await bundle(file);
  let lost = [];
  const stray = (e) => {
    lost.push(`a promise failed and nothing handled it: ${e?.message ?? e}`);
  };
  process.on("unhandledRejection", stray);
  try {
    const server = await made.load(), life = server.contract.life, out = [];
    const except = new Map(Object.entries(life.except ?? {}));
    const promises = [...Object.keys(lifeRules).filter((r) => !except.has(r) && (r !== "hidden" || React.Activity)).map((r) => lifeRules[r]), ...Object.keys(life.keeps ?? {}), ...Object.keys(life.calls ?? {})];
    for (const [start, props] of Object.entries(life.starts)) {
      const bad = /* @__PURE__ */ new Map();
      let runs = 0;
      const breaks = (promise, acts, why) => {
        const old = bad.get(promise);
        if (promises.includes(promise) && (!old || acts.length < old.acts.length)) bad.set(promise, { acts, why });
      };
      let html = "";
      try {
        html = Server.renderToString(React.createElement(server.view, silent(props)));
      } catch (e) {
        breaks(lifeRules.server, [], `drawing it on a server throws: ${e.message}`);
      }
      const once = async (path, how = {}) => {
        runs++;
        const w = world(JSDOM), log = [], errors = [], old = console.error;
        lost = [];
        console.error = (...a) => {
          const said = format(a);
          if (!/not wrapped in act\(|not configured to support act/.test(said)) errors.push(said);
        };
        let root, done = true, last = "";
        try {
          const view = (await made.load()).view, host = w.document.getElementById("root"), wrap = (p, mode2) => {
            let el = React.createElement(view, p);
            if (React.Activity && mode2) el = React.createElement(React.Activity, { mode: mode2 }, el);
            return how.strict ? React.createElement(React.StrictMode, null, el) : el;
          };
          let now = watched(props, log);
          const mode = how.hide && React.Activity ? "visible" : void 0, problem = (e) => errors.push(e?.message ?? String(e));
          if (how.hydrate) {
            host.innerHTML = html;
            await act(() => {
              root = ReactDOM.hydrateRoot(host, wrap(now), { onRecoverableError: problem, onUncaughtError: problem });
            });
            if (errors.length) {
              breaks(lifeRules.server, [], first(errors));
              return null;
            }
          } else {
            root = ReactDOM.createRoot(host, { onUncaughtError: problem, onRecoverableError: problem });
            await act(() => root.render(wrap(now, mode)));
          }
          const settle = () => act(async () => {
            await new Promise((r) => setImmediate(r));
          });
          const look = (so, hadFocus) => {
            errors.push(...lost.splice(0));
            for (const [k, why] of inspect(w.document, hadFocus)) breaks(lifeRules[k], so, why);
            if (errors.length) {
              breaks(lifeRules.errors, so, first(errors));
              return false;
            }
            const page2 = pageOf(w.document);
            for (const [k, rule] of Object.entries(life.keeps ?? {})) {
              let ok;
              try {
                ok = rule(page2, so);
              } catch (e) {
                ok = null;
                breaks(k, so, `the rule itself throws: ${e.message}`);
              }
              if (ok === false) breaks(k, so, `the page is then ${short(host.innerHTML)}`);
            }
            for (const [k, rule] of Object.entries(life.calls ?? {})) if (rule(log) !== true) breaks(k, so, `it had called ${log.map((c) => `${c.name}(${c.args.map(shown).join(", ").slice(0, 60)})`).join(", ") || "nothing"}`);
            return true;
          };
          await settle();
          if (!look([], null)) return null;
          for (const [i, name] of path.entries()) {
            const what = life.acts[name], had = () => w.lastFocus() ?? null, so = path.slice(0, i + 1);
            try {
              if (typeof what === "function") await act(async () => {
                what(personOf(w));
              });
              else {
                now = { ...now, ...watched(what.props, log) };
                await act(() => root.render(wrap(now, mode)));
              }
            } catch (e) {
              if (e instanceof CantAct) {
                done = false;
                break;
              }
              errors.push(e.message);
            }
            if (how.hide && React.Activity) {
              const before = host.innerHTML;
              await act(() => root.render(wrap(now, "hidden")));
              await act(() => root.render(wrap(now, "visible")));
              if (plain(host.innerHTML) !== plain(before)) breaks(lifeRules.hidden, so, `it was ${short(before)}, and came back as ${short(host.innerHTML)}`);
            }
            await settle();
            if (!look(so, how.hide ? null : nameFocus(had()))) return null;
          }
          last = host.innerHTML;
        } catch (e) {
          breaks(lifeRules.errors, path, e.message);
          return null;
        } finally {
          try {
            if (root) await act(() => root.unmount());
            const left = w.left();
            if (left) breaks(lifeRules.leftovers, path, left);
          } catch {
          }
          console.error = old;
          w.close();
        }
        return { done, log, html: last };
      };
      if (html) await once([], { hydrate: true });
      const names = Object.keys(life.acts ?? {});
      let front = [[]], all = true, whole = 0, tried = 0, of = 0;
      for (let d = 0; d <= (names.length ? DEPTH : 0) && front.length; d++) {
        const next = [];
        tried = 0;
        of = front.length;
        for (const path of front) {
          if (runs >= MAX_RUNS && d > 2) {
            all = false;
            break;
          }
          tried++;
          const r = await once(path);
          if (!r?.done) continue;
          if (d < 2) {
            const twice = await once(path, { strict: true });
            const calls = (l) => l.filter((c) => /^on[A-Z]/.test(c.name)).map((c) => `${c.name}(${c.args.map(shown).join(", ")})`);
            if (twice && calls(twice.log).join("\n") !== calls(r.log).join("\n")) breaks(lifeRules.twice, path, `in StrictMode it calls ${calls(twice.log).join(", ").slice(0, 160) || "nothing"}. Without it, it calls ${calls(r.log).join(", ").slice(0, 160) || "nothing"}`);
            else if (twice && plain(twice.html) !== plain(r.html)) breaks(lifeRules.twice, path, `in StrictMode the page is ${short(twice.html)}. Without it, it is ${short(r.html)}`);
            await once(path.length ? path : [], { hide: true });
          }
          for (const n of names) next.push([...path, n]);
        }
        if (all) whole = d;
        front = next;
      }
      for (const p of promises) {
        const b = bad.get(p);
        out.push({ file, line, start, promise: p, status: b ? "broken" : "checked", runs, ...b ? { acts: b.acts, why: b.why } : all ? {} : { why: `every order of ${whole} acts was tried, and ${tried.toLocaleString("en-US")} of the ${of.toLocaleString("en-US")} orders of ${whole + 1}. With fewer acts in one contract, all of them fit` } });
      }
    }
    return out;
  } finally {
    process.off("unhandledRejection", stray);
    made.done();
  }
}
var CantAct = class extends Error {
};
var first = (l) => l[0].split("\n")[0].slice(0, 220);
var format = (a) => {
  let i = 1;
  const s = String(a[0] instanceof Error ? a[0].message : a[0]).replace(/%[sdoO]/g, () => String(a[i++] ?? ""));
  return s;
};
var plain = (h) => h.replace(/ style="[^"]*"/g, "").replace(/[«_:]?r[\w]+[»_:]/g, "id");
var short = (h) => h.length > 200 ? `${h.slice(0, 200)}…` : h || "empty";
var silent = (p) => Object.fromEntries(Object.entries(p).map(([k, v]) => [k, typeof v === "function" && /^on[A-Z]/.test(k) ? () => void 0 : v]));
var watched = (p, log) => Object.fromEntries(Object.entries(p).map(([k, v]) => [k, typeof v === "function" ? (...args) => {
  log.push({ name: k, args });
  return v(...args);
} : v]));
function world(JSDOM) {
  const dom = new JSDOM(`<!doctype html><body><div id="root"></div></body>`, { url: "http://localhost/", pretendToBeVisual: true }), win = dom.window, g = globalThis, saved = /* @__PURE__ */ new Map();
  const set = (k, value) => {
    if (!saved.has(k)) saved.set(k, Object.getOwnPropertyDescriptor(g, k));
    Object.defineProperty(g, k, { value, configurable: true, writable: true });
  };
  for (const k of pageNames) if (win[k] !== void 0) set(k, typeof win[k] === "function" && /^[a-z]/.test(k) ? win[k].bind(win) : k === "window" ? win : win[k]);
  set("IS_REACT_ACT_ENVIRONMENT", true);
  class Watcher {
    observe() {
    }
    unobserve() {
    }
    disconnect() {
    }
    takeRecords() {
      return [];
    }
  }
  for (const k of ["ResizeObserver", "IntersectionObserver"]) {
    set(k, Watcher);
    win[k] = Watcher;
  }
  if (!win.matchMedia) win.matchMedia = (q) => ({ matches: false, media: q, addEventListener() {
  }, removeEventListener() {
  }, addListener() {
  }, removeListener() {
  } });
  set("matchMedia", win.matchMedia);
  for (const k of ["scrollIntoView", "setPointerCapture", "releasePointerCapture", "scrollTo", "animate"]) win.Element.prototype[k] ??= () => void 0;
  win.Element.prototype.hasPointerCapture ??= () => false;
  let last = null;
  win.document.addEventListener("focusin", (e) => {
    last = e.target;
  }, true);
  win.document.addEventListener("focusout", (e) => {
    if (e.target.isConnected) last = null;
  }, true);
  let now = Date.UTC(2026, 0, 1), id = 1;
  const due = /* @__PURE__ */ new Map(), RealDate = Date;
  const later = (every) => (f, ms = 0, ...args) => {
    due.set(id, { at: now + Math.max(0, ms), every: every ? Math.max(1, ms) : null, f, args });
    return id++;
  };
  const clock = { setTimeout: later(false), setInterval: later(true), clearTimeout: (n) => due.delete(n), clearInterval: (n) => due.delete(n), requestAnimationFrame: (f) => later(false)(() => f(now), 16), cancelAnimationFrame: (n) => due.delete(n) };
  for (const [k, v] of Object.entries(clock)) {
    set(k, v);
    win[k] = v;
  }
  set("Date", class extends RealDate {
    constructor(...a) {
      super(...a.length ? a : [now]);
    }
    static now() {
      return now;
    }
  });
  const pass = (ms) => {
    const end = now + ms;
    for (let n = 0; n < 1e3; n++) {
      const [k, t] = [...due].filter(([, t2]) => t2.at <= end).sort((a, b) => a[1].at - b[1].at)[0] ?? [];
      if (k === void 0 || !t) break;
      now = Math.max(now, t.at);
      if (t.every === null) due.delete(k);
      else t.at += t.every;
      t.f(...t.args);
    }
    now = end;
  };
  const byThePage = (stack = "") => /[\\/](jsdom|@asamuzakjp|nwsapi)[\\/]/.test(stack.split("\n")[2] ?? "");
  const kept = /* @__PURE__ */ new Map();
  for (const [name, target] of [["window", win], ["document", win.document], ["the body", win.document.body]]) {
    const add = target.addEventListener.bind(target), remove = target.removeEventListener.bind(target), live = /* @__PURE__ */ new Map(), key = (t, o) => `${t}${(typeof o === "object" ? o?.capture : o) ? " (capture)" : ""}`, count = (k) => kept.set(`${k} on ${name}`, live.get(k)?.size ?? 0);
    target.addEventListener = (t, f, o) => {
      add(t, f, o);
      if (!f || o?.once || t === "selectionchange" && name === "document" || byThePage(new Error().stack)) return;
      const k = key(t, o);
      live.set(k, (live.get(k) ?? /* @__PURE__ */ new Set()).add(f));
      count(k);
      o?.signal?.addEventListener("abort", () => {
        live.get(k)?.delete(f);
        count(k);
      });
    };
    target.removeEventListener = (t, f, o) => {
      remove(t, f, o);
      const k = key(t, o);
      live.get(k)?.delete(f);
      count(k);
    };
  }
  return {
    window: win,
    document: win.document,
    pass,
    lastFocus: () => last,
    left: () => {
      const l = [...kept].find(([, n]) => n > 0), t = [...due.values()].find((t2) => t2.every !== null);
      return l ? `a listener for ${l[0]} is still there after it is gone` : t ? "an interval is still running after it is gone" : null;
    },
    close: () => {
      for (const [k, d] of saved) if (d) Object.defineProperty(g, k, d);
      else delete g[k];
      win.close();
    }
  };
}
var named = (e) => {
  const by = e.getAttribute("aria-labelledby"), d = e.ownerDocument;
  return (e.getAttribute("aria-label") ?? (by ? by.split(/\s+/).map((i) => d.getElementById(i)?.textContent ?? "").join(" ") : null) ?? e.labels?.[0]?.textContent ?? (/^(BUTTON|A|SUMMARY|OPTION|LABEL)$/.test(e.tagName) || /^(button|link|option|tab|menuitem|menuitemradio|menuitemcheckbox|switch|checkbox|radio|treeitem)$/.test(e.getAttribute("role") ?? "") ? e.textContent : null) ?? e.getAttribute("placeholder") ?? "").trim();
};
function findParts(d, part) {
  if (/^[#.[]/.test(part)) return [...d.querySelectorAll(part)];
  const q = JSON.stringify(part), own = [...d.querySelectorAll(`[data-part=${q}]`)];
  if (own.length) return own;
  const test = [...d.querySelectorAll(`[data-testid=${q}]`)];
  return test.length ? test : [...d.body.querySelectorAll("button,a,input,textarea,select,summary,[role],[aria-label],[tabindex]")].filter((e) => named(e) === part);
}
var nameFocus = (a) => a ? { e: a, name: a.getAttribute("data-part") ?? (named(a).slice(0, 40) || a.tagName.toLowerCase()) } : null;
var pageOf = (d) => {
  const one2 = (p) => findParts(d, p)[0];
  return { has: (p) => !!one2(p), count: (p) => findParts(d, p).length, text: (p) => one2(p)?.textContent ?? "", texts: (p) => findParts(d, p).map((e) => e.textContent ?? ""), checked: (p) => {
    const e = one2(p), said = e?.getAttribute("aria-checked");
    return e?.indeterminate || said === "mixed" ? "mixed" : e?.checked === true || said === "true";
  }, disabled: (p) => {
    const e = one2(p);
    return !!e && (e.matches(":disabled") || e.getAttribute("aria-disabled") === "true");
  }, value: (p) => String(one2(p)?.value ?? ""), attr: (p, n) => one2(p)?.getAttribute(n) ?? null, focused: (p) => {
    const e = one2(p), a = d.activeElement;
    return !!e && !!a && (e === a || e.contains(a));
  } };
};
function personOf(w) {
  const d = w.document, win = w.window, at = (p) => {
    const e = findParts(d, p)[0];
    if (!e) throw new CantAct(p);
    return e;
  };
  const off = (e) => e.disabled === true || !!e.closest("fieldset[disabled]");
  const mouse = (e, type) => {
    const C = /^pointer/.test(type) ? win.PointerEvent ?? win.MouseEvent : win.MouseEvent;
    return e.dispatchEvent(new C(type, { bubbles: !/enter|leave/.test(type), cancelable: true, composed: true, button: 0, pointerId: 1, pointerType: "mouse", isPrimary: true, view: win }));
  };
  const focusable = (e) => !e ? null : e.matches("button,a[href],input,textarea,select,summary,[tabindex],[contenteditable]") && !off(e) ? e : focusable(e.parentElement);
  const setText = (e, v) => {
    Object.getOwnPropertyDescriptor(e.tagName === "TEXTAREA" ? win.HTMLTextAreaElement.prototype : win.HTMLInputElement.prototype, "value").set.call(e, v);
    e.dispatchEvent(new win.InputEvent("input", { bubbles: true, data: v.at(-1) ?? null }));
  };
  return {
    press(p) {
      const e = at(p);
      if (off(e)) throw new CantAct(p);
      mouse(e, "pointerdown");
      if (mouse(e, "mousedown")) {
        const f = focusable(e);
        if (f) f.focus();
        else d.activeElement?.blur?.();
      }
      mouse(e, "pointerup");
      mouse(e, "mouseup");
      if (e.isConnected) mouse(e, "click");
    },
    type(p, text) {
      const e = at(p);
      if (off(e) || e.readOnly) throw new CantAct(p);
      e.focus();
      setText(e, "");
      for (const c of text) setText(e, e.value + c);
    },
    paste(p, text) {
      const e = at(p);
      if (off(e) || e.readOnly) throw new CantAct(p);
      e.focus();
      const E = win.ClipboardEvent ?? win.Event, paste = new E("paste", { bubbles: true, cancelable: true });
      Object.defineProperty(paste, "clipboardData", { value: { getData: () => text, types: ["text/plain"], files: [], items: [] } });
      if (e.dispatchEvent(paste)) setText(e, e.value + text);
    },
    key(key, how = {}) {
      const e = d.activeElement ?? d.body, code = key === " " ? "Space" : /^[a-z]$/i.test(key) ? `Key${key.toUpperCase()}` : key;
      const send = (type) => e.dispatchEvent(new win.KeyboardEvent(type, { key, code, bubbles: true, cancelable: true, composed: true, shiftKey: !!how.shift, ctrlKey: !!how.ctrl, altKey: !!how.alt, metaKey: !!how.meta, isComposing: !!how.composing, repeat: !!how.held, ...how.composing ? { keyCode: 229 } : {} }));
      const go = send("keydown");
      if (go && key === "Tab") {
        const all = [...d.querySelectorAll("button,a[href],input,textarea,select,summary,[tabindex],[contenteditable]")].filter((x) => x.tabIndex >= 0 && !off(x)), i = all.indexOf(e);
        (all[(i + (how.shift ? -1 : 1) + all.length) % all.length] ?? d.body).focus();
      }
      if (go && key === "Enter" && !how.composing) {
        if (/^(BUTTON|A|SUMMARY)$/.test(e.tagName)) e.click();
        else if (e.tagName === "INPUT") e.form?.requestSubmit();
      }
      send("keyup");
      if (go && key === " " && (e.tagName === "BUTTON" || e.tagName === "INPUT" && /^(checkbox|radio)$/.test(e.type))) e.click();
    },
    focus(p) {
      at(p).focus();
    },
    hover(p) {
      const e = at(p);
      for (const t of ["pointerover", "pointerenter", "mouseover", "mouseenter", "pointermove", "mousemove"]) mouse(e, t);
    },
    wait(ms) {
      w.pass(ms);
    }
  };
}
function* inspect(d, hadFocus) {
  const seen = /* @__PURE__ */ new Map();
  for (const e of d.querySelectorAll("[id]")) seen.set(e.id, (seen.get(e.id) ?? 0) + 1);
  const twice = [...seen].find(([, n]) => n > 1);
  if (twice) yield ["ids", `${twice[1]} elements have the id "${twice[0]}"`];
  for (const a of ["aria-labelledby", "aria-describedby", "aria-activedescendant", "aria-errormessage"]) for (const e of d.querySelectorAll(`[${a}]`)) for (const id of e.getAttribute(a).split(/\s+/).filter(Boolean)) if (!d.getElementById(id)) {
    yield ["references", `${a} names "${id}", and nothing on the page has that id`];
    return;
  }
  const now = d.activeElement;
  if (now && now !== d.body && now.matches(":disabled")) yield ["focus", `"${nameFocus(now).name}" has the focus and is now disabled, so no key does anything. Someone using a keyboard is stuck`];
  if (hadFocus && !hadFocus.e.isConnected && (!d.activeElement || d.activeElement === d.body)) yield ["focus", `"${hadFocus.name}" had the focus, and now nothing does. Someone using a keyboard starts again at the top`];
}

// lib/shape.mjs
import { createHash } from "node:crypto";
import ts3 from "ts-ast";
var LOOKS = /^(className|class|style|data-(slot|variant|size|sidebar|spacing|testid|part)|classNames)$/;
var ICONS = /lucide|tabler|icon|phosphor|hugeicons|remixicon/i;
function shapes(code, file = "x.tsx") {
  let js;
  try {
    js = ts3.transpileModule(code, { fileName: file, compilerOptions: { target: ts3.ScriptTarget.ESNext, module: ts3.ModuleKind.ESNext, jsx: ts3.JsxEmit.Preserve, verbatimModuleSyntax: false } }).outputText;
  } catch {
    return null;
  }
  const sf = ts3.createSourceFile("x.jsx", js, ts3.ScriptTarget.Latest, true, ts3.ScriptKind.JSX), icons = /* @__PURE__ */ new Set(), from = [], out = {};
  for (const s of sf.statements) if (ts3.isImportDeclaration(s)) {
    const mod = s.moduleSpecifier.text;
    from.push(mod);
    const names = [s.importClause?.name, ...s.importClause?.namedBindings?.elements?.map((e) => e.name) ?? []].filter(Boolean).map((n) => n.text);
    if (ICONS.test(mod)) names.forEach((n) => icons.add(n));
  }
  const say2 = (n) => {
    if (n.word) return n.word;
    if (ts3.isJsxElement(n) || ts3.isJsxSelfClosingElement(n)) {
      const open = ts3.isJsxElement(n) ? n.openingElement : n, tag = open.tagName.getText(sf);
      if (icons.has(tag) || tag === "IconPlaceholder") return "<icon/>";
      const parts = [];
      let run2 = [];
      for (const a of open.attributes.properties) {
        if (ts3.isJsxSpreadAttribute(a)) {
          parts.push(...run2.sort(), say2(a));
          run2 = [];
          continue;
        }
        const name = a.name.getText(sf);
        if (!LOOKS.test(name)) run2.push(`${name}=${a.initializer ? say2(a.initializer) : "true"}`);
      }
      parts.push(...run2.sort());
      const kids = ts3.isJsxElement(n) ? n.children.map(say2).filter(Boolean).join("") : "";
      return `<${tag.replace(/^React\./, "")} ${parts.join(" ")}>${kids}</>`;
    }
    if (ts3.isJsxText(n)) return n.text.trim().replace(/\s+/g, " ");
    if (ts3.isJsxExpression(n)) return n.expression ? `{${say2(n.expression)}}` : "";
    if (ts3.isPropertyAccessExpression(n) && n.expression.getText(sf) === "React") return n.name.text;
    if (ts3.isCallExpression(n) && /^(cn|cva|clsx|cx|twMerge|buttonVariants|toggleVariants)$/.test(n.expression.getText(sf))) return "looks()";
    if (ts3.isStringLiteralLike(n)) return JSON.stringify(n.text);
    if ((ts3.isBindingElement(n) || ts3.isPropertyAssignment(n) || ts3.isShorthandPropertyAssignment(n)) && LOOKS.test((n.propertyName ?? n.name).getText(sf).replace(/["']/g, ""))) return "";
    if (ts3.isExpressionStatement(n) && /\.displayName\s*=/.test(n.getText(sf))) return "";
    if (ts3.isParenthesizedExpression(n)) return say2(n.expression);
    if (!n.getChildCount(sf)) return n.kind === ts3.SyntaxKind.SemicolonToken || n.kind === ts3.SyntaxKind.CommaToken ? "" : n.getText(sf);
    return n.getChildren(sf).map(say2).filter(Boolean).join(" ");
  };
  const body = (f) => {
    const b = f.body;
    return ts3.isBlock(b) ? [...f.parameters, b] : [...f.parameters, { kind: -1, getChildCount: () => 1, getChildren: () => [{ word: "{ return" }, b, { word: "}" }] }];
  };
  const add = (name, n) => {
    const s = say2(n).replace(/\s+/g, " ");
    out[name] = createHash("sha256").update(s).digest("hex").slice(0, 12);
    if (add.text) add.text[name] = s;
  };
  if (shapes.debug) add.text = shapes.debug;
  for (const s of sf.statements) {
    if (ts3.isFunctionDeclaration(s) && s.name) add(s.name.text, { kind: -1, getChildCount: () => 1, getChildren: () => [...s.parameters, s.body].filter(Boolean) });
    else if (ts3.isVariableStatement(s)) {
      for (const d of s.declarationList.declarations) if (ts3.isIdentifier(d.name) && d.initializer) add(d.name.text, ts3.isArrowFunction(d.initializer) || ts3.isFunctionExpression(d.initializer) ? { kind: -1, getChildCount: () => 1, getChildren: () => body(d.initializer) } : d.initializer);
    }
  }
  return { parts: out, exports: exported(sf), base: from.some((m) => m.startsWith("@base-ui")) ? "base" : from.some((m) => /^(@radix-ui\/|radix-ui$)/.test(m)) ? "radix" : from.some((m) => /react-aria/.test(m)) ? "aria" : "none", from };
}
function exported(sf) {
  const names = /* @__PURE__ */ new Set();
  for (const s of sf.statements) {
    if (ts3.isExportDeclaration(s) && s.exportClause?.elements) for (const e of s.exportClause.elements) names.add(e.name.text);
    else if (s.modifiers?.some((m) => m.kind === ts3.SyntaxKind.ExportKeyword)) {
      if (s.name) names.add(s.name.text);
      else for (const d of s.declarationList?.declarations ?? []) names.add(d.name.getText(sf));
    }
  }
  return [...names];
}

// shadcn/run.mjs
var here = dirname3(fileURLToPath2(import.meta.url));
var self = fileURLToPath2(import.meta.url);
var data = (f) => JSON.parse(readFileSync2(join3(here, f), "utf8"));
var plural = (n, w) => `${n} ${w}${n === 1 ? "" : "s"}`;
var stop = (why) => {
  console.error(why);
  process.exit(2);
};
function above(dir, name) {
  for (let d = resolve2(dir); ; d = dirname3(d)) {
    if (existsSync2(join3(d, name))) return d;
    if (dirname3(d) === d) return null;
  }
}
var loose = (f) => {
  try {
    return new Function(`return (${readFileSync2(f, "utf8")})`)();
  } catch {
    return {};
  }
};
function uiFolder(root) {
  const alias = data5(join3(root, "components.json"))?.aliases, want = alias?.ui ?? (alias?.components ? `${alias.components}/ui` : null);
  if (!want) return null;
  for (const c of ["tsconfig.json", "tsconfig.app.json", "tsconfig.web.json", "jsconfig.json"]) {
    const t = existsSync2(join3(root, c)) ? loose(join3(root, c)).compilerOptions : null;
    for (const [k, to] of Object.entries(t?.paths ?? {})) if (k.endsWith("*") && want.startsWith(k.slice(0, -1))) for (const p of to) {
      const d = resolve2(root, t.baseUrl ?? ".", p.replace("*", want.slice(k.length - 1)));
      if (existsSync2(d)) return d;
    }
  }
  for (const s of ["src", "."]) {
    const d = join3(root, s, want.replace(/^[@~]\//, ""));
    if (existsSync2(d)) return d;
  }
  return null;
}
var data5 = (f) => {
  try {
    return JSON.parse(readFileSync2(f, "utf8"));
  } catch {
    return null;
  }
};
var make = `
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
  const dir = join3(work, name.replace(/\W+/g, "-"));
  mkdirSync2(dir, { recursive: true });
  writeFileSync2(join3(dir, "make.mjs"), make);
  const contract = join3(dir, `${basename2(file, ".tsx")}.contract.jsx`), q = JSON.stringify;
  writeFileSync2(contract, `import { contract } from "anttscript"
import * as ui from ${q(file)}
${needsMore.map((m, i) => `import * as m${i} from ${q(m)}`).join("\n")}
import { pack } from ${q(source)}
import { make } from "./make.mjs"
const made = make(pack[${q(name)}], { ...ui, __on: ${q(on)}, __wrapped: ${wrapped} }, { ${needsMore.map((m, i) => `${q(m)}: m${i}`).join(", ")} })
export default contract(made.view, { life: made.life })
`);
  const Real = Date, fixed = Real.UTC(2026, 0, 1);
  globalThis.Date = class extends Real {
    constructor(...a) {
      super(...a.length ? a : [fixed]);
    }
    static now() {
      return fixed;
    }
  };
  await withAPage(root, dir, from);
  drawBetween(root);
  if (noHiding) createRequire2(join3(root, "x.js"))("react").Activity = void 0;
  const results = await checkLife(contract), met = globalThis.__antt?.met ?? {};
  return { results: results.map(({ file: _f, line: _l, ...r }) => r), met };
}
async function withAPage(root, dir, from) {
  const need2 = createRequire2(join3(root, "x.js")), { JSDOM } = tryEach(() => need2("jsdom"), () => createRequire2(import.meta.url)("jsdom"));
  const w = new JSDOM("<!doctype html><body></body>", { url: "http://localhost/", pretendToBeVisual: true }).window, was = {};
  for (const k of ["window", "document", "navigator", "HTMLElement", "Element", "Node", "Event", "KeyboardEvent", "MouseEvent", "HTMLInputElement", "SVGElement", "ShadowRoot", "MutationObserver", "getComputedStyle", "DocumentFragment"]) {
    was[k] = Object.getOwnPropertyDescriptor(globalThis, k);
    Object.defineProperty(globalThis, k, { value: k === "window" ? w : w[k], configurable: true, writable: true });
  }
  w.ResizeObserver = class {
    observe() {
    }
    unobserve() {
    }
    disconnect() {
    }
  };
  w.matchMedia = () => ({ matches: false, addEventListener() {
  }, removeEventListener() {
  }, addListener() {
  }, removeListener() {
  } });
  const load = join3(dir, "load.mjs");
  writeFileSync2(load, from.map((m) => `await import(${JSON.stringify(m)}).catch(() => {})`).join("\n"));
  restOfThePage(w);
  try {
    await import(pathToFileURL2(load).href);
  } finally {
    for (const [k, d] of Object.entries(was)) if (d) Object.defineProperty(globalThis, k, d);
    else delete globalThis[k];
  }
}
function restOfThePage(w) {
  for (const k of Object.getOwnPropertyNames(w)) if (/^[A-Z]/.test(k) && (!(k in globalThis) || /^(EventTarget|AbortController|AbortSignal)$/.test(k))) {
    const own = Object.getOwnPropertyDescriptor(globalThis, k), old = globalThis[k];
    try {
      Object.defineProperty(globalThis, k, { get: () => globalThis.window?.[k] ?? old, set(value) {
        Object.defineProperty(globalThis, k, { value, configurable: true, writable: true });
      }, configurable: true, enumerable: own?.enumerable ?? false });
    } catch {
    }
  }
}
function drawBetween(root) {
  const React = createRequire2(join3(root, "x.js"))("react"), act = React.act, said = globalThis.__antt ??= { met: {}, start: "" };
  if (!act) return;
  React.act = async (f) => {
    const r = await act(f);
    for (const [p, ms] of said.later?.splice(0) ?? []) for (const [i, at] of [0, 16, 34, 50, 100, 300].entries()) {
      const step = i === 5 ? Math.max(0, ms - 200) : Math.min(at, ms);
      if (step || !i) await act(async () => {
        p.wait(step);
      });
    }
    return r;
  };
}
var tryEach = (...fs) => {
  let e;
  for (const f of fs) try {
    return f();
  } catch (x) {
    e = x;
  }
  throw e;
};
function judge(name, def, info, { results, met }, known) {
  const out = [], own = known?.[info.on]?.[name] ?? {};
  const drawn = results.filter((r) => r.promise === lifeRules.errors);
  const failed = drawn.find((r) => r.status === "broken" && r.acts?.length === 0);
  if (!results.length) return [{ status: "not checked", why: "nothing could be drawn" }];
  if (failed) return [{ status: "not checked", why: `your copy couldn't be drawn by itself: ${failed.why}` }];
  if (results[0].status === "not checked") return [{ status: "not checked", why: results[0].why }];
  const opened = !def.popup || Object.keys(met).some((k) => k.endsWith(" __popup"));
  const threw = drawn.find((r) => r.status === "broken");
  if (!opened) return [{ status: "not checked", why: `it never opened here, so nothing about it was tried${threw ? `. After ${threw.acts.join(", ")}: ${threw.why}` : ""}` }];
  const byPromise = Map.groupBy(results.filter((r) => r.promise !== "__popup"), (r) => r.promise);
  for (const [promise, rs] of byPromise) {
    const p = def.promises[promise] ?? def.calls?.[promise], bad = rs.filter((r) => r.status === "broken").sort((a, b) => (a.acts?.length ?? 0) - (b.acts?.length ?? 0))[0];
    const tried = !p || rs.some((r) => met[`${r.start} ${promise}`]), says = p?.says ?? promise, kind = p?.kind ?? "rule", runs = rs.reduce((n, r) => n + r.runs, 0);
    if (bad) out.push({ status: "broken", id: `${name}/${p ? promise : Object.keys(lifeRules).find((k) => lifeRules[k] === promise)}`, kind, says, start: bad.start, acts: bad.acts ?? [], why: bad.why, ...own[says] ? { reported: own[says] } : {}, whose: own[says] ? "shadcn" : info.edited.length ? "changed" : "came" });
    else out.push({ status: tried ? "kept" : "not checked", id: `${name}/${promise}`, kind, says, runs, ...tried ? {} : { why: "its case never came up" } });
  }
  return out;
}
async function main(argv) {
  const opt = {}, names = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--accept" || a === "--ui" || a === "--learn" || a === "--also") opt[a.slice(2)] = argv[++i];
    else if (a.startsWith("--")) opt[a.slice(2)] = true;
    else names.push(a);
  }
  const root = above(process.cwd(), "components.json") ?? above(process.cwd(), "package.json");
  if (!root) stop("Run this inside a project that has a components.json.");
  const ui = opt.ui ? resolve2(opt.ui) : uiFolder(root);
  if (!ui || !existsSync2(ui)) stop(`I couldn't find your components from components.json. Say where they are: --ui src/components/ui`);
  const copies = data("copies.json").copies, known = existsSync2(join3(here, "known.json")) ? data("known.json").broken : {};
  const bundled = await esbuild2.build({ entryPoints: [join3(here, "promises.jsx")], bundle: true, write: false, format: "esm", platform: "node", packages: "external", jsx: "automatic", logLevel: "silent" });
  const at = join3(root, ".antt");
  mkdirSync2(at, { recursive: true });
  if (!existsSync2(join3(at, ".gitignore"))) writeFileSync2(join3(at, ".gitignore"), "*\n");
  const work = mkdtempSync2(join3(at, "shadcn-")), code = join3(work, "pack.mjs");
  writeFileSync2(code, bundled.outputFiles[0].text);
  const { pack } = await import(pathToFileURL2(code).href), more = opt.also ? resolve2(opt.also) : null;
  if (more) {
    const b = await esbuild2.build({ entryPoints: [more], bundle: true, write: false, format: "esm", platform: "node", packages: "external", jsx: "automatic", logLevel: "silent" });
    writeFileSync2(join3(work, "more.mjs"), b.outputFiles[0].text);
    for (const [k, d] of Object.entries((await import(pathToFileURL2(join3(work, "more.mjs")).href)).pack)) pack[k] = { ...d, source: more };
  }
  const jobs = [], skipped = [], kits = popupKits(ui);
  for (const [name, def] of Object.entries(pack)) {
    const component = def.file ?? name, file = join3(ui, `${component}.tsx`);
    if (names.length && !names.includes(component)) continue;
    if (!existsSync2(file)) continue;
    const text = readFileSync2(file, "utf8"), s = shapes(text), missing = def.needs.filter((n) => !s?.exports.includes(n));
    const edited = Object.entries(s?.parts ?? {}).filter(([n, h]) => !copies[component]?.[n]?.[h]).map(([n]) => n);
    const info = { on: /@base-ui/.test(text) || s.base === "none" && usesBase(ui) ? "base" : "radix", edited, file: relative(process.cwd(), file) };
    if (missing.length) {
      skipped.push({ name, info, result: [{ status: "not checked", why: `your copy has no ${missing.join(", ")}` }] });
      continue;
    }
    const own = text.split(/\n(?=(?:export )?(?:function|const) )/).find((x) => /^(export )?(function|const) CommandDialog\b/.test(x)) ?? "";
    jobs.push({ name, def, info, job: { root, name, file, on: info.on, wrapped: /<Command\b/.test(own), needsMore: def.with ?? [], from: kits, work, source: def.source ?? join3(here, "promises.jsx"), noHiding: !!def.except?.hidden } });
  }
  const done = [...skipped], t0 = Date.now();
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(availableParallelism(), jobs.length || 1) }, async () => {
    while (next < jobs.length) {
      const j = jobs[next++], t = Date.now(), r = await run(j.job);
      done.push({ name: j.name, info: j.info, ms: Date.now() - t, result: r.error ? [{ status: "not checked", why: r.error }] : judge(j.name, j.def, j.info, r, known) });
    }
  }));
  rmSync2(work, { recursive: true, force: true });
  done.sort((a, b) => a.name.localeCompare(b.name));
  finish(done, { root, opt, seconds: (Date.now() - t0) / 1e3, copies });
}
var popupKits = (ui) => [...new Set(readdirSync(ui).filter((f) => /\.[jt]sx?$/.test(f)).flatMap((f) => [...readFileSync2(join3(ui, f), "utf8").matchAll(/from\s+["']([^"'.~][^"']*)["']/g)].map((m) => m[1])).filter((m) => /^(@radix-ui\/|radix-ui|@base-ui|cmdk|vaul|react-day-picker|input-otp|react-aria|@react-aria|@headlessui\/|@floating-ui\/|embla)/.test(m)))];
var usesBase = (ui) => {
  try {
    return /@base-ui/.test(readFileSync2(join3(ui, "button.tsx"), "utf8") + readFileSync2(join3(ui, "dialog.tsx"), "utf8"));
  } catch {
    return false;
  }
};
var run = (job) => new Promise((ok) => {
  const c = fork(self, [], { env: { ...process.env, ANTT_ONE: "1", NODE_ENV: "development", TZ: "UTC" }, stdio: ["ignore", "ignore", "pipe", "ipc"] });
  let err = "", got = null;
  const clock = setTimeout(() => {
    got ??= { error: "it took longer than two minutes" };
    c.kill();
  }, 12e4);
  c.stderr.on("data", (d) => {
    err += d;
  });
  c.on("message", (m) => {
    got = m;
  });
  c.on("exit", () => {
    clearTimeout(clock);
    ok(got ?? { error: `it stopped: ${err.trim().split("\n").find((l) => /Error/.test(l)) ?? "no reason given"}` });
  });
  c.send(job);
});
function finish(done, { root, opt, seconds }) {
  const listFile = join3(here, "accepted.json"), accepted = existsSync2(listFile) ? JSON.parse(readFileSync2(listFile, "utf8")) : {};
  const all = done.flatMap((d) => d.result.map((r) => ({ ...r, component: d.name, info: d.info }))), broken = all.filter((r) => r.status === "broken"), fresh = broken.filter((r) => !(r.id in accepted));
  if (opt.learn) {
    console.log(JSON.stringify(Object.fromEntries(done.map((d) => [d.name, d.result.filter((r) => r.status === "broken").map((r) => r.says)]).filter(([, l]) => l.length))));
    return;
  }
  if (opt.json) console.log(JSON.stringify({ version: 1, seconds, components: done.map((d) => ({ name: d.name, file: d.info.file, on: d.info.on, changed: d.info.edited, results: d.result })) }));
  else say(done, fresh, broken.length - fresh.length, seconds, opt);
  if (typeof opt.accept === "string" && opt.accept.trim()) {
    for (const r of fresh) accepted[r.id] = opt.accept;
    writeFileSync2(listFile, JSON.stringify(accepted, null, 2) + "\n");
    console.log(`
Put ${plural(fresh.length, "finding")} aside in ${relative(root, listFile)}, with your reason.`);
    return;
  }
  process.exitCode = fresh.some((r) => r.kind !== "choice") ? 1 : all.some((r) => r.status === "kept") ? 0 : 2;
}
function say(done, fresh, aside, seconds, opt) {
  const l = [], show = (r) => l.push(`  ${r.component}: ${r.says}`, `      ${r.acts.length ? `after ${r.acts.join(", ")}` : "as soon as it's drawn"}, from "${r.start}"${/^(ids|references|focus|errors|twice|hidden|server|leftovers)$/.test(r.id.split("/")[1]) ? `. ${r.why.replace(/^after .*?: /, "")}` : ""}`, `      ${r.info.file}  (${r.id}${r.reported ? `, shadcn-ui/ui#${r.reported}` : ""})`);
  const group = (title, note, rs) => {
    if (rs.length) {
      l.push("", `${title} (${rs.length})`, `  ${note}`);
      rs.forEach(show);
    }
  };
  const real = fresh.filter((r) => r.kind !== "choice");
  group("Broken since your copy was changed", "shadcn's own copy keeps these, and your file isn't the one that came from it.", real.filter((r) => r.whose === "changed"));
  group("Broken in shadcn's own copy too", "Already reported to shadcn, under the number beside each. Yours to fix or to live with.", real.filter((r) => r.whose === "shadcn"));
  group("Broken as it came", "The file does what shadcn's did. Look at the versions of the packages under it.", real.filter((r) => r.whose === "came"));
  group("Different from shadcn, maybe on purpose", "These never fail.", fresh.filter((r) => r.kind === "choice"));
  const lost = done.filter((d) => d.result.length === 1 && d.result[0].status === "not checked");
  if (lost.length) l.push("", `Not checked (${lost.length})`, ...lost.map((d) => `  ${d.name}: ${d.result[0].why}`));
  const some = done.filter((d) => !lost.includes(d)).flatMap((d) => d.result.filter((r) => r.status === "not checked").map((r) => `  ${d.name}: ${r.says}. ${r.why}`));
  if (some.length) l.push("", `Not checked, in components that were (${some.length})`, ...some);
  if (opt.verbose) l.push("", "Kept", ...done.flatMap((d) => d.result.filter((r) => r.status === "kept").map((r) => `  ${d.name}: ${r.says}`)));
  const kept = done.reduce((n, d) => n + d.result.filter((r) => r.status === "kept").length, 0), files = new Map(done.map((d) => [d.info.file, d.info.edited.length]));
  console.log([
    `${plural(files.size, "component")} read. Still doing what shadcn's did: ${[...files.values()].filter((n) => !n).length}. Changed: ${[...files.values()].filter(Boolean).length}.`,
    `${kept} promises kept, ${plural(fresh.length, "finding")}${aside ? `, and ${aside} put aside earlier` : ""}. ${seconds.toFixed(0)} seconds, in a simulated page. No browser was used, so nothing here is about sizes, colors, scrolling or touch.`,
    ...l
  ].join("\n"));
}
if (process.env.ANTT_ONE && process.send) process.once("message", async (job) => {
  let r;
  try {
    r = await one(job);
  } catch (e) {
    r = { error: String(e?.errors?.[0]?.text ?? e?.message ?? e).split("\n")[0] };
  }
  process.send(r, () => process.exit(0));
});
else await main(process.argv.slice(2));
