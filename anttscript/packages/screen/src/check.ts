// Runs every promise at every whole-pixel width, in every phase. This tests
// each case one by one. It is a check of this screen, not a proof about others.
import { parseScreen } from "./format.ts";
import type { Screen } from "./format.ts";
import { layout } from "./layout.ts";
import { phases, slotLines } from "./order.ts";
import type { Order, Phase } from "./order.ts";
import { limits, promises, standard } from "./promises.ts";
import type { Fault, PromiseRule } from "./promises.ts";
import { canMeasure } from "./text.ts";

export type Range = [from: number, to: number];
export interface Broken {
  promise: string; title: string; fault: Fault; phase: Phase;
  /** Every width where this fails. */
  ranges: Range[];
  /** The widest width where it fails: where you first see it while narrowing the window. */
  edge: number;
  /** The width where it is worst. */
  worst: number;
}
export type Report =
  | { ok: boolean; kind: "checked"; screen: Screen; broken: Broken[]; kept: string[]; cases: number; widths: Range; promises: string[] }
  | { ok: false; kind: "unreadable"; problems: string[] };

export interface Options { promises?: readonly string[]; widths?: Range }

export function check(input: unknown, order: Order, options: Options = {}): Report {
  const parsed = parseScreen(input);
  if (!parsed.ok) return { ok: false, kind: "unreadable", problems: parsed.problems };
  for (const slot of ["items", "fee", "total"] as const) for (const l of slotLines(slot, order))
    for (const c of l.label + l.amount) if (!canMeasure(c)) return { ok: false, kind: "unreadable", problems: [`the order has a character the host can't measure: ${JSON.stringify(c)}`] };

  const wanted = options.promises ?? standard;
  const rules: PromiseRule[] = wanted.map(id => {
    const rule = promises.find(p => p.id === id);
    if (!rule) throw new Error(`unknown promise "${id}"`);
    return rule;
  });
  const [lo, hi] = options.widths ?? [limits.minWidth, limits.maxWidth];
  if (!Number.isInteger(lo) || !Number.isInteger(hi) || lo < 1 || lo > hi) throw new Error("widths must be a range of whole pixels");

  const found = new Map<string, Broken>();
  let cases = 0;
  for (const phase of phases) for (let width = lo; width <= hi; width++) {
    cases++;
    const scene = layout(parsed.screen, width, order, phase);
    for (const rule of rules) for (const fault of rule.check(scene)) {
      // One finding per promise, part and kind of problem, whatever the numbers in it.
      const key = [rule.id, phase, fault.part ?? fault.box ?? "", fault.why.replace(/\d+(\.\d+)?/g, "#")].join("|");
      const b = found.get(key);
      if (!b) { found.set(key, { promise: rule.id, title: rule.title, fault, phase, ranges: [[width, width]], edge: width, worst: width }); continue; }
      const last = b.ranges.at(-1)!;
      if (last[1] === width - 1) last[1] = width; else if (last[1] !== width) b.ranges.push([width, width]);
      b.edge = width;
      if (fault.how > b.fault.how) { b.fault = fault; b.worst = width; }
    }
  }
  // The same fault in both phases is one finding.
  const merged = new Map<string, Broken>();
  for (const b of found.values()) {
    const key = [b.promise, b.fault.part ?? b.fault.box ?? "", b.fault.why.replace(/\d+(\.\d+)?/g, "#")].join("|");
    const m = merged.get(key);
    if (!m || count(b) > count(m)) merged.set(key, b);
  }
  const broken = [...merged.values()];
  const bad = new Set(broken.map(b => b.promise));
  return { ok: broken.length === 0, kind: "checked", screen: parsed.screen, broken, kept: rules.map(r => r.id).filter(id => !bad.has(id)), cases, widths: [lo, hi], promises: rules.map(r => r.id) };
}
const count = (b: Broken) => b.ranges.reduce((n, [a, z]) => n + z - a + 1, 0);

/** What a team's usual tests might look at: one phone, one laptop. */
export function usualTests(screen: Screen, order: Order, widths: readonly number[] = [390, 1280]): { width: number; ok: boolean }[] {
  return widths.map(w => ({ width: w, ok: check(screen, order, { promises: ["present", "inside"], widths: [w, w] }).ok }));
}

export function sayRanges(ranges: Range[], full: Range = [limits.minWidth, limits.maxWidth]): string {
  if (ranges.length === 1 && ranges[0]![0] === full[0] && ranges[0]![1] === full[1]) return "at every width";
  const text = ranges.slice(0, 3).map(([a, b]) => (a === b ? `${a}` : `${a} to ${b}`)).join(", ");
  return `at ${text}${ranges.length > 3 ? ` and ${ranges.length - 3} more ranges` : ""} px`;
}
/** One line a person or an AI can act on. */
export const explain = (b: Broken): string =>
  `${b.fault.why} at ${b.worst} px wide. It fails ${sayRanges(b.ranges)}${b.phase === "paying" ? " while paying" : ""}. Promise: ${b.title}.`;
