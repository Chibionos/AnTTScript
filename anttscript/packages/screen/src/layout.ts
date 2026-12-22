// The host's own layout rules, in whole pixels. The renderer puts every part
// exactly where this function says, so CSS never gets to decide.
import type { Node, Screen, Text } from "./format.ts";
import { buttonLabel, slotLines } from "./order.ts";
import type { Order, Phase } from "./order.ts";
import type { Color } from "./tokens.ts";
import { lineHeight, textWidth, wrap } from "./text.ts";

export type Part = "items" | "fee" | "total" | "pay" | "cancel";
export interface TextLine { text: string; x: number; y: number; w: number }
export interface Placed {
  id: number; parent: number | null; kind: Node["type"]; part?: Part;
  x: number; y: number; w: number; h: number;
  background?: Color; color?: Color; size?: number; strong?: boolean; radius: number;
  lines: TextLine[]; ownWords?: string;
  /** A word didn't fit on a line and was cut in two. */
  split?: boolean;
}
export interface Scene { width: number; height: number; boxes: Placed[] }

const LABEL_PAD = 20, AMOUNT_GAP = 16;
const up = Math.ceil;

interface Built { w: number; h: number; boxes: Placed[] }

export function layout(screen: Screen, width: number, order: Order, phase: Phase = "ready"): Scene {
  let next = 0;
  const visible = (n: Node) => width >= (n.when?.from ?? 0) && width < (n.when?.below ?? Infinity);
  const isRow = (n: Node) => n.type === "row" && width >= (n.stackBelow ?? 0);
  const kids = (n: Node) => ("children" in n ? n.children.filter(visible) : []);

  /** The width a part takes when nothing squeezes it. */
  function natural(n: Node): number {
    if (n.type === "text") {
      if (n.text !== undefined) return up(textWidth(n.text, n.size, n.strong));
      return Math.max(...slotLines(n.slot!, order).map(l => up(textWidth(l.label, n.size, n.strong)) + AMOUNT_GAP + up(textWidth(l.amount, n.size, n.strong))), 0);
    }
    if (n.type === "button") return up(textWidth(buttonLabel(n.slot, phase), n.size, true)) + 2 * LABEL_PAD;
    if (n.type === "sidebar") return n.width;
    const list = kids(n), pad = 2 * (n.padding ?? 0);
    if (!list.length) return pad;
    return isRow(n)
      ? pad + list.reduce((s, c) => s + natural(c), 0) + (list.length - 1) * (n.gap ?? 0)
      : pad + Math.max(...list.map(natural));
  }

  function buildText(n: Text, id: number, w: number): Built {
    const lh = lineHeight(n.size), lines: TextLine[] = [];
    let y = 0, split = false;
    const widest = (text: string) => Math.max(0, ...text.split(" ").map(word => up(textWidth(word, n.size, n.strong))));
    const put = (text: string, x: number) => lines.push({ text, x, y, w: up(textWidth(text, n.size, n.strong)) });
    if (n.text !== undefined) { split = widest(n.text) > w; for (const t of wrap(n.text, w, n.size, n.strong)) { put(t, 0); y += lh; } }
    else for (const l of slotLines(n.slot!, order)) {
      const aw = up(textWidth(l.amount, n.size, n.strong)), room = w - aw - AMOUNT_GAP;
      const beside = room >= widest(l.label); // otherwise the amount goes under its label
      if (!beside && widest(l.label) > w) split = true;
      const parts = wrap(l.label, beside ? room : w, n.size, n.strong);
      parts.forEach((t, i) => { put(t, 0); if (beside && i === 0) put(l.amount, w - aw); y += lh; });
      if (!beside) { put(l.amount, 0); y += lh; }
    }
    return { w, h: y, boxes: [{ id, parent: null, kind: "text", part: n.slot, x: 0, y: 0, w, h: y, color: n.color, size: n.size, strong: n.strong ?? false, radius: 0, lines, ownWords: n.text, split }] };
  }

  function build(n: Node, w: number): Built {
    const id = next++;
    if (n.type === "text") return buildText(n, id, w);
    if (n.type === "button") {
      const text = buttonLabel(n.slot, phase), tw = up(textWidth(text, n.size, true)), lh = lineHeight(n.size);
      return { w, h: n.height, boxes: [{
        id, parent: null, kind: "button", part: n.slot, x: 0, y: 0, w, h: n.height, background: n.background, color: n.color, size: n.size, strong: true, radius: n.radius ?? 0,
        lines: [{ text, x: Math.floor((w - tw) / 2), y: Math.floor((n.height - lh) / 2), w: tw }],
      }] };
    }
    const pad = n.padding ?? 0, gap = n.gap ?? 0, list = kids(n), inner = Math.max(0, w - 2 * pad);
    const own: Placed = { id, parent: null, kind: n.type, x: 0, y: 0, w, h: 0, background: n.background, radius: n.radius ?? 0, lines: [] };
    const boxes: Placed[] = [own];
    const add = (b: Built, dx: number, dy: number) => { for (const p of b.boxes) { p.x += dx; p.y += dy; p.parent ??= id; boxes.push(p); } };

    if (isRow(n) && n.type === "row") {
      const widths = list.map(natural);
      let free = inner - widths.reduce((a, b) => a + b, 0) - Math.max(0, list.length - 1) * gap;
      const some = (test: (c: Node) => boolean) => list.map((c, i) => (test(c) ? i : -1)).filter(i => i >= 0);
      const canShrink = some(c => (c.type === "text" && c.shrink === true) || c.type === "stack" || c.type === "row");
      const canGrow = some(c => c.type === "button" && c.fill === true);
      if (free < 0 && canShrink.length) {
        const base = canShrink.reduce((s, i) => s + widths[i]!, 0), target = Math.max(0, base + free);
        let left = target;
        canShrink.forEach((i, k) => { const v = k === canShrink.length - 1 ? left : Math.floor((target * widths[i]!) / Math.max(1, base)); widths[i] = v; left -= v; });
        free = Math.min(0, base + free);
      } else if (free > 0 && canGrow.length) {
        let left = free;
        canGrow.forEach((i, k) => { const v = k === canGrow.length - 1 ? left : Math.floor(free / canGrow.length); widths[i]! += v; left -= v; });
        free = 0;
      }
      const slack = Math.max(0, free), between = n.justify === "between" && list.length > 1;
      let x = pad + (n.justify === "end" ? slack : n.justify === "center" ? Math.floor(slack / 2) : 0);
      const built = list.map((c, i) => build(c, widths[i]!));
      const tallest = Math.max(0, ...built.map(b => b.h));
      built.forEach((b, i) => {
        add(b, x, pad + (n.align === "end" ? tallest - b.h : n.align === "center" ? Math.floor((tallest - b.h) / 2) : 0));
        x += b.w + gap + (between && i < list.length - 1 ? Math.floor((slack * (i + 1)) / (list.length - 1)) - Math.floor((slack * i) / (list.length - 1)) : 0);
      });
      own.h = tallest + 2 * pad;
    } else {
      let y = pad;
      list.forEach((c, i) => {
        const stretch = c.type === "stack" || c.type === "row" || (c.type === "button" && c.fill) || (c.type === "text" && c.slot !== undefined);
        const cw = stretch ? inner : c.type === "text" ? Math.min(natural(c), inner) : natural(c);
        const b = build(c, cw), slack = Math.max(0, inner - cw);
        const align = n.type === "sidebar" ? "start" : n.align;
        add(b, pad + (align === "end" ? slack : align === "center" ? Math.floor(slack / 2) : 0), y);
        y += b.h + (i < list.length - 1 ? gap : 0);
      });
      own.h = y + pad;
    }
    return { w, h: own.h, boxes };
  }

  const built = build(screen.root, width);
  return { width, height: built.h, boxes: built.boxes };
}
