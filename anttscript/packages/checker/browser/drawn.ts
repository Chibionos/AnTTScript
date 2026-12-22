// Reads what a page has drawn, for the rules in ../src/measure.ts. It runs in
// the page. Anything it can't know, such as a color over a picture, is said.
import type { Drawn, RGBA } from "../src/measure.ts";

const pressed = `a[href],button,select,textarea,summary,input:not([type="hidden"]),[role="button"],[role="link"],[role="checkbox"],[role="switch"],[role="radio"],[role="tab"],[role="menuitem"],[role="option"]`;

function colorOf(css: string): RGBA | null {
  const m = /^rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:\s*[,/]\s*([\d.]+)(%?))?\s*\)$/.exec(css);
  if (m) return [Number(m[1]), Number(m[2]), Number(m[3]), m[4] === undefined ? 1 : Number(m[4]) / (m[5] ? 100 : 1)];
  if (css === "transparent") return [0, 0, 0, 0];
  // Newer color spaces are painted onto one pixel and read back.
  try {
    const c = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
    if (!c) return null;
    c.canvas.width = c.canvas.height = 1; c.fillStyle = css; c.fillRect(0, 0, 1, 1);
    const [r, g, b, a] = c.getImageData(0, 0, 1, 1).data;
    return [r!, g!, b!, a! / 255];
  } catch { return null; }
}
const px = (s: string) => Number.parseFloat(s) || 0;

/** The most characters that share one line. */
function longestLine(texts: Text[]): number {
  let most = 0, n = 0, top = Number.NaN;
  const range = document.createRange();
  if (typeof range.getClientRects !== "function") return 0;
  for (const t of texts) for (let i = 0; i < Math.min(t.data.length, 4000); i++) {
    range.setStart(t, i); range.setEnd(t, i + 1);
    const r = range.getClientRects()[0];
    if (!r || r.width === 0) continue;
    if (Math.abs(r.top - top) > r.height / 2 || Number.isNaN(top)) { most = Math.max(most, n); n = 0; top = r.top; }
    n++;
  }
  return Math.max(most, n);
}

/** Something that isn't around the words can still be drawn behind them. */
function behind(el: Element, r: DOMRect): string | undefined {
  if (typeof document.elementsFromPoint !== "function") return undefined;
  const stack = document.elementsFromPoint(r.left + r.width / 2, r.top + r.height / 2), at = stack.indexOf(el);
  const other = at < 0 ? undefined : stack.slice(at + 1).find(o => { if (o.contains(el)) return false; const s = getComputedStyle(o); return /^(IMG|VIDEO|CANVAS|svg|PICTURE|IFRAME)$/i.test(o.tagName) || s.backgroundImage !== "none" || (colorOf(s.backgroundColor)?.[3] ?? 1) > 0; });
  return other ? "something else is drawn behind it" : undefined;
}
const why = (blurred: string | undefined) => (blurred ? { blurred } : {});

export function drawn(root: Element, mainAction?: string): Drawn[] {
  const out: Drawn[] = [], ids = new Map<Element, number>();
  const visit = (el: Element, parent: number | null, under: RGBA[], blurred: string | undefined): void => {
    const s = getComputedStyle(el);
    if (s.display === "none") return;
    const r = el.getBoundingClientRect(), id = out.length, texts = [...el.childNodes].filter((n): n is Text => n.nodeType === 3 && (n as Text).data.trim() !== ""), text = texts.map(t => t.data.trim()).join(" ");
    const back = colorOf(s.backgroundColor);
    if (!back) blurred = "its background is in a form that can't be read";
    else if (back[3] === 1) { under = [back]; blurred = undefined; } else if (back[3] > 0) under = [back, ...under];
    if (s.backgroundImage && s.backgroundImage !== "none") blurred = "there is a picture or a gradient behind it";
    if (s.opacity !== "" && Number(s.opacity) < 1) blurred = "it is see-through, so its color depends on what is behind it";
    const color = colorOf(s.color), button = el.matches(pressed), hidden = s.visibility === "hidden", part = el.getAttribute("data-part"), said = (el.getAttribute("aria-label") ?? el.textContent ?? "").trim().replace(/\s+/g, " ").slice(0, 30);
    const type = el.tagName === "INPUT" ? (el as HTMLInputElement).type : "";
    ids.set(el, id);
    out.push({
      id, parent, name: part ?? (said ? `"${said}"` : `<${el.tagName.toLowerCase()}>`), box: hidden ? { x: r.left, y: r.top, w: 0, h: 0 } : { x: r.left, y: r.top, w: r.width, h: r.height },
      ...(s.display.startsWith("inline") && !s.display.startsWith("inline-") && el.parentElement && [...el.parentElement.childNodes].some(n => n.nodeType === 3 && (n as Text).data.trim() !== "") ? { inline: true } : {}),
      ...(text && !hidden ? { text, size: px(s.fontSize), bold: Number(s.fontWeight) >= 700 || s.fontWeight === "bold", longest: longestLine(texts), under, ...(color ? { color } : {}), ...why(blurred ?? (color ? behind(el, r) : "its color is in a form that can't be read")) } : {}),
      gaps: [["padding above", s.paddingTop], ["padding below", s.paddingBottom], ["padding on the left", s.paddingLeft], ["padding on the right", s.paddingRight], ["a gap between rows", s.rowGap], ["a gap between columns", s.columnGap]].map(([name, v]) => ({ name: name!, px: px(v!) })).filter(g => g.px > 0),
      ...(button || (el.tagName === "LABEL" && el.querySelector("input")) ? { target: true } : {}),
      ...((type === "checkbox" || type === "radio") && s.getPropertyValue("appearance") !== "none" && r.width <= 16 ? { native: true } : {}),
      ...((el as HTMLButtonElement).disabled || el.closest("[aria-disabled='true'],:disabled") ? { disabled: true } : {}),
      ...(mainAction && el.matches(mainAction) ? { main: true } : {}),
    });
    if (el.tagName.toLowerCase() === "svg") return;
    for (const c of el.children) visit(c, id, under, blurred);
  };
  visit(root, null, [], undefined);
  return out;
}
