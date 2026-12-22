// A generated screen is data in this small format, never code. Five layout
// parts, named tokens, and slots that the host fills in with its own words
// and its own numbers.
import { colors } from "./tokens.ts";
import type { Color } from "./tokens.ts";
import { canMeasure } from "./text.ts";

/** The node is drawn only when from <= width < below. */
export interface When { from?: number; below?: number }
interface Base { when?: When }
interface Box extends Base { gap?: number; padding?: number; background?: Color; radius?: number; children: Node[] }

export interface Stack extends Box { type: "stack"; align?: "start" | "center" | "end" }
export interface Row extends Box {
  type: "row"; align?: "start" | "center" | "end"; justify?: "start" | "center" | "end" | "between";
  /** Below this width the row becomes a stack. */
  stackBelow?: number;
}
export interface Sidebar extends Box { type: "sidebar"; width: number }
export interface Text extends Base {
  type: "text"; size: number; color: Color; strong?: boolean;
  /** May give up width inside a row, and wrap. */
  shrink?: boolean;
  /** The screen's own words. Leave out when `slot` is set. */
  text?: string;
  /** The host's words and numbers. */
  slot?: "items" | "fee" | "total";
}
export interface Button extends Base {
  type: "button"; slot: "pay" | "cancel"; size: number; height: number;
  background: Color; color: Color; radius?: number;
  /** Fill the width it is given. Otherwise it is as wide as its label. */
  fill?: boolean;
}
export type Node = Stack | Row | Sidebar | Text | Button;
export interface Screen { version: 1; root: Stack }

export type Parsed = { ok: true; screen: Screen } | { ok: false; problems: string[] };

type Field = (v: unknown) => string | null;
const int = (lo: number, hi: number): Field => v =>
  Number.isInteger(v) && (v as number) >= lo && (v as number) <= hi ? null : `must be a whole number from ${lo} to ${hi}`;
const bool: Field = v => (typeof v === "boolean" ? null : "must be true or false");
const oneOf = (list: readonly string[]): Field => v =>
  typeof v === "string" && list.includes(v) ? null : `must be one of ${list.join(", ")}`;
const words: Field = v => {
  if (typeof v !== "string" || v.trim() === "") return "must be some text";
  if (v.length > 80) return "must be 80 characters or fewer";
  const bad = [...v].find(c => !canMeasure(c));
  return bad ? `has a character the host can't measure: ${JSON.stringify(bad)}` : null;
};
const when: Field = v => {
  if (typeof v !== "object" || v === null || Array.isArray(v)) return "must be an object";
  for (const [k, x] of Object.entries(v)) {
    if (k !== "from" && k !== "below") return `has an unknown field "${k}"`;
    const p = int(0, 10000)(x);
    if (p) return `${k} ${p}`;
  }
  return null;
};

const color = oneOf(colors);
const box = { gap: int(0, 200), padding: int(0, 200), background: color, radius: int(0, 40), when };
const align = oneOf(["start", "center", "end"]);
const shapes: Record<string, { need: Record<string, Field>; may: Record<string, Field>; children: boolean }> = {
  stack: { need: {}, may: { ...box, align }, children: true },
  row: { need: {}, may: { ...box, align, justify: oneOf(["start", "center", "end", "between"]), stackBelow: int(0, 10000) }, children: true },
  sidebar: { need: { width: int(1, 2000) }, may: box, children: true },
  text: { need: { size: int(1, 96), color }, may: { strong: bool, shrink: bool, text: words, slot: oneOf(["items", "fee", "total"]), when }, children: false },
  button: { need: { slot: oneOf(["pay", "cancel"]), size: int(1, 96), height: int(1, 200), background: color, color }, may: { radius: int(0, 100), fill: bool, when }, children: false },
};

const MAX_NODES = 60, MAX_DEPTH = 8;

/** Reads untrusted data. Anything the format doesn't name is refused. */
export function parseScreen(input: unknown): Parsed {
  const problems: string[] = [];
  let count = 0;
  const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

  function visit(v: unknown, at: string, depth: number): void {
    if (problems.length > 20) return;
    if (++count > MAX_NODES) { if (count === MAX_NODES + 1) problems.push(`the screen has more than ${MAX_NODES} parts`); return; }
    if (depth > MAX_DEPTH) { problems.push(`${at} is nested more than ${MAX_DEPTH} deep`); return; }
    if (!isObject(v)) { problems.push(`${at} must be an object`); return; }
    const shape = typeof v.type === "string" && Object.hasOwn(shapes, v.type) ? shapes[v.type]! : null;
    if (!shape) { problems.push(`${at} has the unknown type ${JSON.stringify(v.type)}`); return; }
    for (const k of Object.keys(shape.need)) if (!Object.hasOwn(v, k)) problems.push(`${at} (${v.type}) needs "${k}"`);
    for (const [k, x] of Object.entries(v)) {
      if (k === "type" || (k === "children" && shape.children)) continue;
      const field = Object.hasOwn(shape.need, k) ? shape.need[k]! : Object.hasOwn(shape.may, k) ? shape.may[k]! : null;
      const p = field ? field(x) : "isn't part of the format";
      if (p) problems.push(`${at} (${v.type}): "${k}" ${p}`);
    }
    if (v.type === "text" && (v.text === undefined) === (v.slot === undefined)) problems.push(`${at} (text) needs either "text" or "slot", not both`);
    if (shape.children) {
      if (!Array.isArray(v.children)) problems.push(`${at} (${v.type}) needs a list of children`);
      else v.children.forEach((c, i) => visit(c, `${at}.children[${i}]`, depth + 1));
    }
  }

  if (!isObject(input)) return { ok: false, problems: ["the screen must be an object"] };
  for (const k of Object.keys(input)) if (k !== "version" && k !== "root") problems.push(`"${k}" isn't part of the format`);
  if (input.version !== 1) problems.push(`"version" must be 1`);
  visit(input.root, "root", 0);
  if (isObject(input.root) && input.root.type !== "stack") problems.push("root must be a stack");
  if (isObject(input.root) && input.root.when !== undefined) problems.push("root can't be hidden");
  // Copy, so nobody can change the screen after it was checked.
  return problems.length ? { ok: false, problems } : { ok: true, screen: structuredClone(input) as unknown as Screen };
}
