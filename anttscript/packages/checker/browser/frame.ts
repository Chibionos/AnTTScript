// Runs inside the page that shows one component. It draws a state, then
// answers questions about where things are and how they are styled.
import { createElement } from "react";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import type { Contracted, Screen } from "anttscript";
import { drawn } from "./drawn.ts";

declare const __ANTT_CONTRACTS__: Record<string, Contracted<any>>;
type Rect = { x: number; y: number; w: number; h: number };
interface Seen { box: Rect | null; inside: boolean; covered: boolean }

let root: ReturnType<typeof createRoot> | undefined;
const part = (name: string) => document.querySelector<HTMLElement>(`[data-part="${CSS.escape(name)}"]`);

function mount(file: string, look: string, theme: string): void {
  const c = __ANTT_CONTRACTS__[file]!, l = c.contract.looks![look]!;
  document.documentElement.dataset.theme = theme;
  root?.unmount();
  const host = document.createElement("div");
  document.body.replaceChildren(host);
  root = createRoot(host);
  flushSync(() => root!.render(createElement(c.view as any, l.props)));
}

function look(name: string): Seen {
  const el = part(name);
  if (!el) return { box: null, inside: false, covered: false };
  const r = el.getBoundingClientRect(), box = { x: r.left, y: r.top, w: r.width, h: r.height };
  const drawn = r.width > 0 && r.height > 0 && el.checkVisibility({ opacityProperty: true, visibilityProperty: true });
  // Text can be wider than its own box, so ask for the text's own edges too.
  const range = document.createRange();
  range.selectNodeContents(el);
  const edges = [r, ...range.getClientRects()], left = Math.min(...edges.map(e => e.left)), right = Math.max(...edges.map(e => e.right));
  let inside = drawn && left >= -0.01 && right <= window.innerWidth + 0.01;
  for (let p = el.parentElement; inside && p; p = p.parentElement) {
    const s = getComputedStyle(p);
    if (s.overflowX !== "visible" && p !== document.documentElement && p !== document.body) { const q = p.getBoundingClientRect(); inside = left >= q.left - 0.01 && right <= q.right + 0.01; }
  }
  const xs = [0.1, 0.5, 0.9].map(k => r.left + r.width * k), y = r.top + r.height / 2;
  const covered = drawn && xs.some(x => { const top = document.elementFromPoint(x, y); return top !== null && top !== el && !el.contains(top) && !top.contains(el); });
  return { box, inside, covered };
}

/** Pieces of text whose heights overlap are on one line. */
function linesOf(el: HTMLElement | null): number {
  if (!el) return 0;
  const range = document.createRange();
  range.selectNodeContents(el);
  let n = 0, bottom = -Infinity;
  for (const r of [...range.getClientRects()].filter(r => r.width > 0).sort((a, b) => a.top - b.top)) { if (r.top >= bottom - 1) { n++; bottom = r.bottom; } else bottom = Math.max(bottom, r.bottom); }
  return n;
}

/** Asks the component to notice the window's new width, then reads every promise. */
function layoutAt(file: string, sizes: Record<string, number>): Record<string, boolean | string> {
  flushSync(() => window.dispatchEvent(new Event("resize")));
  for (const [name, w] of Object.entries(sizes)) { const el = part(name); if (el) for (const k of ["width", "min-width", "max-width"]) el.style.setProperty(k, `${w}px`, "important"); }
  const cache = new Map<string, Seen>(), see = (n: string) => { let s = cache.get(n); if (!s) cache.set(n, (s = look(n))); return s; };
  const screen: Screen = {
    width: window.innerWidth, height: window.innerHeight,
    has: n => part(n) !== null, inside: n => see(n).inside, covered: n => see(n).covered, box: n => see(n).box, lines: n => linesOf(part(n)),
  };
  const out: Record<string, boolean | string> = {};
  for (const [name, rule] of Object.entries(__ANTT_CONTRACTS__[file]!.contract.layout!.promises)) try { out[name] = rule(screen) === true; } catch (e) { out[name] = String(e); }
  return out;
}

const cssOf = { background: "background-color", color: "color", radius: "border-top-left-radius" } as const;
function styles(file: string): { part: string; rule: string; token: string; expected: string; actual: string | null }[] {
  const out: ReturnType<typeof styles> = [], probe = document.createElement("div");
  document.body.append(probe);
  for (const [name, want] of Object.entries(__ANTT_CONTRACTS__[file]!.contract.styles ?? {})) for (const [rule, token] of Object.entries(want)) {
    const css = cssOf[rule as keyof typeof cssOf];
    probe.style.setProperty(css, rule === "radius" ? `var(--antt-radius-${token})` : `var(--antt-${token})`);
    const el = part(name);
    out.push({ part: name, rule, token, expected: getComputedStyle(probe).getPropertyValue(css), actual: el && getComputedStyle(el).getPropertyValue(css) });
  }
  probe.remove();
  return out;
}

const describe = () => Object.fromEntries(Object.entries(__ANTT_CONTRACTS__).map(([file, c]) => [file, {
  looks: Object.fromEntries(Object.entries(c.contract.looks ?? {}).map(([n, l]) => [n, { width: l.width, themes: l.themes ?? ["light"], hover: l.hover, focus: l.focus }])),
  layout: c.contract.layout ? { width: c.contract.layout.width, trusted: c.contract.layout.trusted ?? {}, promises: Object.keys(c.contract.layout.promises) } : null,
  browser: c.contract.browser ?? null,
  styled: Object.keys(c.contract.styles ?? {}),
}]));
const partsHere = () => [...document.querySelectorAll<HTMLElement>("[data-part]")].map(e => e.dataset.part!);

Object.assign(window, { antt: { mount, layoutAt, styles, describe, partsHere, drawn: (main?: string) => drawn(document.body.firstElementChild!, main) } });
