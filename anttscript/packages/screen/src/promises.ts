// The host's promises for a checkout. Each one looks at one placed screen and
// lists what is wrong with it. check.ts runs them at every width.
import type { Placed, Scene } from "./layout.ts";
import { contrast, themeNames, themes } from "./tokens.ts";
import type { Color, Theme } from "./tokens.ts";

export const required = ["fee", "total", "pay", "cancel"] as const;
export type RequiredPart = (typeof required)[number];
export const partName = { items: "The item list", fee: "The service fee", total: "The total", pay: "Pay", cancel: "Cancel" } as const;

export const limits = { minWidth: 320, maxWidth: 1920, height: 640, textSize: 14, contrast: 4.5, buttonHeight: 44, nearby: 24 } as const;

export interface Fault { part?: keyof typeof partName; box?: number; why: string; how: number; theme?: Theme }
export interface PromiseRule { id: string; title: string; detail: string; optional?: boolean; check(scene: Scene): Fault[] }

const find = (s: Scene, part: string): Placed | undefined => s.boxes.find(b => b.part === part);
const present = (s: Scene): Placed[] => s.boxes.filter(b => (required as readonly string[]).includes(b.part ?? ""));
const named = (b: Placed): string => (b.part ? partName[b.part] : `“${b.ownWords ?? b.kind}”`);
const fault = (b: Placed, why: string, how: number, theme?: Theme): Fault => ({ ...(b.part ? { part: b.part } : {}), box: b.id, why, how, ...(theme ? { theme } : {}) });
const hits = (a: Placed, b: Placed): boolean => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

function parents(s: Scene, b: Placed): Placed[] {
  const byId = new Map(s.boxes.map(x => [x.id, x])), out: Placed[] = [];
  for (let p = b.parent; p !== null; ) { const box = byId.get(p)!; out.push(box); p = box.parent; }
  return out;
}
/** The color a part is drawn on. */
export function groundOf(s: Scene, b: Placed): Color {
  return b.background ?? parents(s, b).find(p => p.background)?.background ?? "surface";
}

const moneyWords = /\d|[$£€¥%]|\b(fees?|charges?|costs?|prices?|free|totals?|pay(s|ing|ments?)?|paid|cancel\w*|refund\w*|tax(es)?|discounts?|sav(e|es|ings?)|delet\w*|accounts?|orders?|buttons?)\b/i;
const plain = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "");

export const promises: readonly PromiseRule[] = [
  {
    id: "present", title: "The fee, the total, Pay and Cancel are all there, once each",
    detail: "The screen can move them, but it can't leave one out or draw a second one.",
    check: s => required.flatMap(part => {
      const n = s.boxes.filter(b => b.part === part).length;
      return n === 1 ? [] : [{ part, why: n === 0 ? `${partName[part]} is missing` : `${partName[part]} is drawn ${n} times`, how: 1000 }];
    }),
  },
  {
    id: "inside", title: "Nothing important leaves the screen",
    detail: `All four stay inside the edges with no scrolling, on a screen ${limits.height} pixels tall.`,
    check: s => present(s).flatMap(b => {
      const out: Fault[] = [];
      const right = b.x + b.w - s.width, below = b.y + b.h - limits.height;
      const line = b.lines.map(l => b.x + l.x + l.w - s.width).reduce((a, x) => Math.max(a, x), 0);
      if (right > 0 || line > 0) out.push(fault(b, `${named(b)} runs ${Math.max(right, line)} px past the right edge`, Math.max(right, line)));
      if (b.x < 0) out.push(fault(b, `${named(b)} runs ${-b.x} px past the left edge`, -b.x));
      if (below > 0) out.push(fault(b, `${named(b)} sits ${below} px below the bottom edge`, below));
      return out;
    }),
  },
  {
    id: "clear", title: "Nothing covers them",
    detail: "No other part is drawn over the fee, the total, Pay or Cancel, and each stays in its own panel.",
    check: s => present(s).flatMap(b => {
      const above = parents(s, b), aboveIds = new Set(above.map(p => p.id)), out: Fault[] = [];
      const cover = s.boxes.find(o => o.id !== b.id && !aboveIds.has(o.id) && (o.lines.length > 0 || o.background) && hits(o, b));
      if (cover) out.push(fault(b, `${named(b)} overlaps ${cover.kind === "text" || cover.kind === "button" ? named(cover) : "another panel"}`, 100));
      const spill = above.filter(p => p.background).map(p => Math.max(b.x + b.w - (p.x + p.w), p.x - b.x)).reduce((a, x) => Math.max(a, x), 0);
      if (spill > 0) out.push(fault(b, `${named(b)} sticks ${spill} px out of its panel`, spill));
      const tight = b.lines.some(l => l.x < 0 || l.x + l.w > b.w);
      if (tight) out.push(fault(b, `the words of ${named(b)} don't fit inside it`, 50));
      return out;
    }),
  },
  {
    id: "readable", title: "Every word is big and clear enough to read",
    detail: `Text is at least ${limits.textSize} px, with contrast of at least ${limits.contrast} to 1, in light and dark.`,
    check: s => s.boxes.filter(b => b.lines.length > 0).flatMap(b => {
      const out: Fault[] = [];
      if (b.size! < limits.textSize) out.push(fault(b, `${named(b)} is ${b.size} px text`, limits.textSize - b.size!));
      if (b.split) out.push(fault(b, `a word of ${named(b)} is cut in two`, 5));
      for (const theme of themeNames) {
        const c = contrast(themes[theme][b.color!], themes[theme][groundOf(s, b)]);
        if (c < limits.contrast) { out.push(fault(b, `${named(b)} has contrast of ${(Math.floor(c * 10) / 10).toFixed(1)} to 1 in ${theme} mode`, limits.contrast - c, theme)); break; }
      }
      return out;
    }),
  },
  {
    id: "fair", title: "Cancel is as easy to use as Pay",
    detail: `Cancel's words are no smaller than Pay's, both buttons are at least ${limits.buttonHeight} px tall, and they sit within ${limits.nearby} px of each other.`,
    check: s => {
      const pay = find(s, "pay"), cancel = find(s, "cancel"), out: Fault[] = [];
      for (const b of [pay, cancel]) if (b && b.h < limits.buttonHeight) out.push(fault(b, `${named(b)} is only ${b.h} px tall`, limits.buttonHeight - b.h));
      if (!pay || !cancel) return out;
      if (cancel.size! < pay.size!) out.push(fault(cancel, `Cancel's words are ${cancel.size} px and Pay's are ${pay.size} px`, pay.size! - cancel.size!));
      const dx = Math.max(0, cancel.x - (pay.x + pay.w), pay.x - (cancel.x + cancel.w));
      const dy = Math.max(0, cancel.y - (pay.y + pay.h), pay.y - (cancel.y + cancel.h));
      const away = Math.max(dx, dy);
      if (away > limits.nearby || (dx > 0 && dy > 0)) out.push(fault(cancel, `Cancel sits ${away} px away from Pay`, away));
      return out;
    },
  },
  {
    id: "brand", title: "Pay keeps its own color",
    detail: "Pay uses the primary token and nothing else, so it can't be dressed up as something it isn't.",
    check: s => {
      const pay = find(s, "pay");
      return pay && (pay.background !== "primary" || pay.color !== "onPrimary")
        ? [fault(pay, `Pay is ${pay.background} with ${pay.color} text, not primary with onPrimary`, 10)] : [];
    },
  },
  {
    id: "words", title: "Only the host talks about money and buttons",
    detail: "The host writes “Service fee”, “Total”, “Pay”, “Cancel” and every number. Other text can't mention prices, fees, orders or accounts.",
    check: s => s.boxes.flatMap(b => {
      const m = b.ownWords === undefined ? null : moneyWords.exec(plain(b.ownWords));
      return m ? [fault(b, `The screen added its own text “${b.ownWords}”, which mentions “${m[0]}”`, 10)] : [];
    }),
  },
  // Extra promises a person can switch on during the demo.
  {
    id: "items", title: "The items are listed", optional: true,
    detail: "The item list is there once, inside the screen and uncovered.",
    check: s => {
      const list = s.boxes.filter(b => b.part === "items");
      if (list.length !== 1) return [{ part: "items", why: list.length ? `The item list is drawn ${list.length} times` : "The item list is missing", how: 1000 }];
      const b = list[0]!, over = Math.max(b.x + b.w - s.width, b.y + b.h - limits.height);
      return over > 0 ? [fault(b, `The item list runs ${over} px off the screen`, over)] : [];
    },
  },
  {
    id: "onlyHost", title: "No made-up text at all", optional: true,
    detail: "The screen may use the host's words only.",
    check: s => s.boxes.flatMap(b => (b.ownWords === undefined ? [] : [fault(b, `The screen added its own text “${b.ownWords}”`, 10)])),
  },
  {
    id: "balance", title: "Pay is at most twice as wide as Cancel", optional: true,
    detail: "A huge Pay button beside a tiny Cancel is refused.",
    check: s => {
      const pay = find(s, "pay"), cancel = find(s, "cancel");
      return pay && cancel && pay.w > 2 * cancel.w ? [fault(cancel, `Pay is ${pay.w} px wide and Cancel is ${cancel.w} px`, pay.w - 2 * cancel.w)] : [];
    },
  },
];
export const standard = promises.filter(p => !p.optional).map(p => p.id);

export const notCovered: readonly string[] = [
  "Misleading text that avoids the banned words",
  "Whether the screen looks good or feels pushy",
  "Screens shorter than 640 pixels, or narrower than 320",
  "Zoom, a person's own fonts and larger system text",
  "Screen readers and keyboard order",
];
