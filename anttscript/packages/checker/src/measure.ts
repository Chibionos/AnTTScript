// The part of taste that can be measured. Each rule reads boxes, colors and
// text sizes as they were drawn, so it works on a browser's page and on any
// other layout with the same facts. What a rule can't tell is said, never passed.

/** One thing on the screen, as it was drawn. */
export interface Drawn {
  id: number; parent: number | null;
  /** What to call it in a message. */
  name: string;
  box: { x: number; y: number; w: number; h: number };
  /** It sits in a line of text, like a link in a sentence. */
  inline?: boolean;
  /** Its own words, without its children's. */
  text?: string;
  size?: number; bold?: boolean;
  /** How many characters its longest line has. */
  longest?: number;
  /** Red, green and blue from 0 to 255, then how solid it is from 0 to 1. */
  color?: RGBA;
  /** The backgrounds under its words, the nearest first. */
  under?: readonly RGBA[];
  /** Why its colors can't be known, such as a picture behind it. */
  blurred?: string;
  /** Padding and gaps, in pixels. */
  gaps?: readonly { name: string; px: number }[];
  /** It can be pressed. */
  target?: boolean;
  /** The browser chose its size. */
  native?: boolean;
  disabled?: boolean;
  /** It is a main action. */
  main?: boolean;
}
export type RGBA = readonly [r: number, g: number, b: number, a: number];

/** What a team turns on in `antt.config.json`. The first two are on when nothing is said. */
export interface Measures {
  contrast?: boolean;
  targets?: boolean;
  /** Edges that almost line up. */
  aligned?: boolean;
  /** A selector for the main action, such as `[data-variant=primary]`. */
  mainAction?: string;
  /** The most characters on one line. */
  lineLength?: number;
  /** The only steps for padding and gaps, in pixels. 0 is always fine. */
  spacing?: readonly number[];
  /** The only text sizes, in pixels. */
  textSizes?: readonly number[];
}
export interface Measured { rule: MeasureId; ok: boolean; why?: string; unsure?: string }
export type MeasureId = keyof Measures;
export interface MeasureRule { id: MeasureId; says: string; from: string; on: "always" | "when set"; check(all: readonly Drawn[], m: Measures): { bad: string[]; unsure?: string[] } }

const over = (top: RGBA, below: RGBA): RGBA => [0, 1, 2].map(i => top[i]! * top[3] + below[i]! * (1 - top[3])).concat(1) as unknown as RGBA;
const light = (c: RGBA) => { const [r, g, b] = [c[0], c[1], c[2]].map(v => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!; };
/** From 1 to 21, as WCAG counts it. */
export function contrastOf(text: RGBA, under: readonly RGBA[]): number {
  const ground = [...under].reverse().reduce<RGBA>((below, c) => over(c, below), [255, 255, 255, 1]), a = light(over(text, ground)), b = light(ground);
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}
const round = (n: number) => Math.round(n * 10) / 10, seen = (d: Drawn) => d.box.w > 0 && d.box.h > 0;
const near = (n: number, steps: readonly number[]) => [...steps].sort((a, b) => Math.abs(a - n) - Math.abs(b - n)).slice(0, 2).sort((a, b) => a - b).join(" or ");

export const measures: readonly MeasureRule[] = [
  {
    id: "contrast", on: "always", says: "Words stand out from what is behind them: 4.5 to 1, or 3 to 1 for large text.",
    from: "WCAG 2.2, 1.4.3 Contrast (Minimum), level AA: https://www.w3.org/TR/WCAG22/#contrast-minimum",
    check: all => {
      const bad: string[] = [], unsure: string[] = [];
      for (const d of all) {
        if (!d.text?.trim() || d.disabled || !seen(d)) continue;
        if (d.blurred || !d.color) { unsure.push(`${d.name}: ${d.blurred ?? "its color isn't known"}`); continue; }
        const large = d.size! >= 24 || (d.bold === true && d.size! >= 18.66), need = large ? 3 : 4.5, c = contrastOf(d.color, d.under ?? []);
        if (c < need) bad.push(`${d.name} has contrast of ${(Math.floor(c * 100) / 100).toFixed(2)} to 1, and needs ${need}`);
      }
      return { bad, unsure };
    },
  },
  {
    id: "targets", on: "always", says: "What can be pressed is at least 24 by 24 pixels, or has that much room around it.",
    from: "WCAG 2.2, 2.5.8 Target Size (Minimum), level AA: https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum.html",
    check: all => {
      // One target inside another, such as a box in its label, is the outer one.
      const byId = new Map(all.map(d => [d.id, d])), inside = (d: Drawn): boolean => { for (let p = d.parent; p !== null; p = byId.get(p)?.parent ?? null) if (byId.get(p)?.target) return true; return false; };
      const targets = all.filter(d => d.target && seen(d) && !inside(d)), small = (d: Drawn) => d.box.w < 24 || d.box.h < 24, mid = (d: Drawn) => [d.box.x + d.box.w / 2, d.box.y + d.box.h / 2] as const;
      return {
        bad: targets.filter(d => small(d) && !d.inline && !d.native && targets.some(o => {
          if (o === d) return false;
          const [x, y] = mid(d), [a, b] = mid(o);
          if (small(o)) return Math.hypot(x - a, y - b) < 24;
          return Math.hypot(x - Math.max(o.box.x, Math.min(x, o.box.x + o.box.w)), y - Math.max(o.box.y, Math.min(y, o.box.y + o.box.h))) < 12;
        })).map(d => `${d.name} is ${round(d.box.w)} by ${round(d.box.h)} pixels, with another one too close`),
      };
    },
  },
  {
    id: "aligned", on: "when set", says: "Things under each other share an edge or a middle, or are clearly apart. An edge that misses by up to 3 pixels looks like a mistake.",
    from: "Lidwell, Holden and Butler, Universal Principles of Design, Alignment. The 3 pixels are ours",
    check: all => {
      const rows = new Map<number | null, Drawn[]>();
      for (const d of all) if (seen(d) && !d.inline) rows.set(d.parent, [...(rows.get(d.parent) ?? []), d]);
      return {
        bad: [...rows.values()].flatMap(list => [...list].sort((a, b) => a.box.y - b.box.y).flatMap((d, i, l) => {
          const p = l[i - 1];
          if (!p || p.box.y + p.box.h > d.box.y + 0.5) return [];
          const left = Math.abs(d.box.x - p.box.x), right = Math.abs(d.box.x + d.box.w - p.box.x - p.box.w), middle = Math.abs(d.box.x + d.box.w / 2 - p.box.x - p.box.w / 2);
          return left > 0.5 && left <= 3 && right > 0.5 && middle > 0.5 ? [`${d.name} starts ${round(left)} pixels ${d.box.x > p.box.x ? "right" : "left"} of ${p.name} above it`] : [];
        })),
      };
    },
  },
  {
    id: "mainAction", on: "when set", says: "A screen has one main action.",
    from: "GOV.UK Design System, Button: avoid using multiple default buttons on a single page: https://design-system.service.gov.uk/components/button/",
    check: all => { const main = all.filter(d => d.main && seen(d)); return { bad: main.length > 1 ? [`${main.length} main actions at once: ${main.map(d => d.name).join(", ")}`] : [] }; },
  },
  {
    id: "lineLength", on: "when set", says: "A line of text isn't too long to find the next one.",
    from: "WCAG 2.2, 1.4.8 Visual Presentation, level AAA, which says 80: https://www.w3.org/WAI/WCAG21/Understanding/visual-presentation.html",
    check: (all, m) => ({ bad: all.filter(d => (d.longest ?? 0) > m.lineLength!).map(d => `${d.name} has a line of ${d.longest} characters, and ${m.lineLength} is the most`) }),
  },
  {
    id: "spacing", on: "when set", says: "Padding and gaps are steps on your scale.",
    from: "Your own scale. Carbon's is one example: https://carbondesignsystem.com/elements/spacing/overview/",
    check: (all, m) => ({ bad: all.filter(seen).flatMap(d => (d.gaps ?? []).filter(g => g.px !== 0 && !m.spacing!.some(s => Math.abs(s - g.px) < 0.05)).slice(0, 1).map(g => `${d.name} has ${g.name} of ${round(g.px)} pixels, and the steps near it are ${near(g.px, m.spacing!)}`)) }),
  },
  {
    id: "textSizes", on: "when set", says: "Text comes in the sizes on your scale.",
    from: "Your own scale",
    check: (all, m) => ({ bad: all.filter(d => d.text?.trim() && seen(d) && !m.textSizes!.some(s => Math.abs(s - d.size!) < 0.05)).map(d => `${d.name} is ${round(d.size!)} pixel text, and the sizes near it are ${near(d.size!, m.textSizes!)}`) }),
  },
];
export const defaultMeasures: Measures = { contrast: true, targets: true };
export const wanted = (m: Measures): MeasureRule[] => measures.filter(r => (r.on === "always" ? m[r.id] !== false : m[r.id] !== undefined && m[r.id] !== false));

/** One answer for each rule that is on. */
export function measure(all: readonly Drawn[], m: Measures = defaultMeasures): Measured[] {
  return wanted(m).map(r => {
    const { bad, unsure = [] } = r.check(all, m), more = (l: string[]) => l.slice(0, 3).join(". ") + (l.length > 3 ? `. And ${l.length - 3} more` : "");
    return { rule: r.id, ok: !bad.length, ...(bad.length ? { why: more(bad) } : {}), ...(unsure.length ? { unsure: more(unsure) } : {}) };
  });
}
/** Says what is wrong with the settings, or null. */
export function wrongMeasures(m: any): string | null {
  if (typeof m !== "object" || m === null || Array.isArray(m)) return "measures has to be an object";
  for (const [k, v] of Object.entries(m)) {
    if (!measures.some(r => r.id === k)) return `it can't measure "${k}". It can measure ${measures.map(r => r.id).join(", ")}`;
    const ok = v === false || (k === "mainAction" ? typeof v === "string" && v.trim() !== "" : k === "lineLength" ? typeof v === "number" && v > 0 : k === "spacing" || k === "textSizes" ? Array.isArray(v) && v.length > 0 && v.every(n => typeof n === "number" && n >= 0) : v === true);
    if (!ok) return `measures.${k} has to be ${k === "mainAction" ? "a selector" : k === "lineLength" ? "a number" : k === "spacing" || k === "textSizes" ? "a list of numbers" : "true or false"}`;
  }
  return null;
}
