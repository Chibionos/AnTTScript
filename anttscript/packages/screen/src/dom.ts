// Turns a placed screen into real elements. Every part and every line of text
// is put at the exact spot the layout gave it. compare() then asks the browser
// where things really ended up.
import type { Placed, Scene } from "./layout.ts";
import { lineHeight } from "./text.ts";
import { themes } from "./tokens.ts";
import type { Theme } from "./tokens.ts";

/** The page must use these for text, or widths won't add up. */
export const textCss = "font-family:'AnTT Inter';font-kerning:none;font-feature-settings:'kern' 0,'liga' 0,'clig' 0,'calt' 0,'ccmp' 0;font-variant-ligatures:none;letter-spacing:0;word-spacing:0;text-rendering:geometricPrecision;text-transform:none;font-style:normal;font-synthesis:none;-webkit-text-size-adjust:none;text-size-adjust:none;";

export interface Handlers { pay?: () => void; cancel?: () => void }

export function render(scene: Scene, theme: Theme, doc: Document, on: Handlers = {}, busy = false): HTMLElement {
  const t = themes[theme];
  const root = doc.createElement("div");
  root.setAttribute("style", `${textCss}position:relative;width:${scene.width}px;height:${scene.height}px;background:${t.surface};color:${t.text};margin:0;`);
  for (const b of scene.boxes) {
    const el = doc.createElement(b.kind === "button" ? "button" : "div");
    el.dataset.box = String(b.id);
    if (b.part) el.dataset.part = b.part;
    el.setAttribute("style",
      `all:unset;display:block;box-sizing:border-box;position:absolute;left:${b.x}px;top:${b.y}px;width:${b.w}px;height:${b.h}px;border-radius:${b.radius}px;` +
      (b.background ? `background:${t[b.background]};` : "") + (b.color ? `color:${t[b.color]};` : "") + (b.kind === "button" ? "cursor:pointer;" : "pointer-events:none;"));
    for (const l of b.lines) {
      const span = doc.createElement("span");
      span.setAttribute("style", `${textCss}position:absolute;display:block;white-space:pre;left:${l.x}px;top:${l.y}px;font-size:${b.size}px;line-height:${lineHeight(b.size!)}px;font-weight:${b.strong ? 600 : 400};`);
      span.textContent = l.text; // always text, never markup
      el.append(span);
    }
    if (b.kind === "button") {
      const button = el as HTMLButtonElement, handler = b.part === "pay" ? on.pay : on.cancel;
      button.type = "button";
      if (b.part === "pay" && busy) button.setAttribute("aria-disabled", "true");
      if (handler) button.addEventListener("click", handler);
    }
    root.append(el);
  }
  return root;
}

export interface Difference { box: number; what: string; expected: number; actual: number }
/** Where the browser disagrees with the layout by more than `slack` pixels. */
export function compare(root: HTMLElement, scene: Scene, slack = 1): Difference[] {
  const origin = root.getBoundingClientRect(), out: Difference[] = [];
  const see = (box: Placed, what: string, expected: number, actual: number, room = slack) => {
    if (!(Math.abs(expected - actual) <= room)) out.push({ box: box.id, what, expected, actual });
  };
  for (const b of scene.boxes) {
    const el = root.querySelector(`[data-box="${b.id}"]`);
    if (!el) { out.push({ box: b.id, what: "missing", expected: 1, actual: 0 }); continue; }
    const r = el.getBoundingClientRect();
    see(b, "left", b.x, r.left - origin.left); see(b, "top", b.y, r.top - origin.top);
    see(b, "width", b.w, r.width); see(b, "height", b.h, r.height);
    [...el.children].forEach((span, i) => {
      const s = span.getBoundingClientRect(), l = b.lines[i]!;
      see(b, `text ${i + 1} left`, b.x + l.x, s.left - origin.left);
      // The layout rounds a line up to a whole pixel, so allow one more below it.
      if (s.width > l.w + slack || s.width < l.w - 1 - slack) out.push({ box: b.id, what: `text ${i + 1} width`, expected: l.w, actual: s.width });
    });
  }
  return out;
}
