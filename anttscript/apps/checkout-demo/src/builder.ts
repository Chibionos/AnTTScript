// A small builder for when there is no AI. It knows a fixed list of phrases
// and says so. It gets no special treatment: its drafts go through the same
// checks, and it repairs them by reading the same findings.
import type { Broken, Button, Color, Node, Row, Screen, Sidebar, Stack, Text } from "anttscript-screen";
import type { Ask, Builder } from "./loop.ts";

type Slot = "items" | "fee" | "total" | "pay" | "cancel" | "title";
type Holder = Stack | Row | Sidebar;
const holds = (n: Node): n is Holder => "children" in n;

function walk(n: Node, f: (n: Node, parent: Holder | null) => void, parent: Holder | null = null): void {
  f(n, parent);
  if (holds(n)) for (const c of [...n.children]) walk(c, f, n);
}
const isSlot = (n: Node, s: Slot) => (s === "title" ? n.type === "text" && n.text !== undefined : "slot" in n && n.slot === s);
function all(root: Node, s: Slot): { node: Text | Button; parent: Holder }[] {
  const out: { node: Text | Button; parent: Holder }[] = [];
  walk(root, (n, p) => { if (p && isSlot(n, s)) out.push({ node: n as Text | Button, parent: p }); });
  return out;
}
const take = (root: Node, s: Slot) => { const found = all(root, s); for (const { node, parent } of found) parent.children.splice(parent.children.indexOf(node), 1); return found.map(f => f.node); };

const fresh = (s: Exclude<Slot, "title">): Text | Button =>
  s === "pay" ? { type: "button", slot: "pay", size: 17, height: 52, background: "primary", color: "onPrimary", radius: 12, fill: true }
  : s === "cancel" ? { type: "button", slot: "cancel", size: 17, height: 52, background: "quiet", color: "onQuiet", radius: 12, fill: true }
  : { type: "text", slot: s, size: s === "total" ? 20 : 16, color: "text", ...(s === "total" ? { strong: true } : {}) };

const nouns: [Slot, RegExp][] = [
  ["fee", /\b(fees?|service charge|charges?)\b/], ["total", /\b(totals?|sum|price|amount)\b/], ["cancel", /\b(cancel(ling|lation)?|exit|way out|back button)\b/],
  ["pay", /\b(pay|buy|purchase|checkout button)\b/], ["items", /\b(items?|products?|list|cart)\b/], ["title", /\b(title|heading|headline|greeting)\b/],
];
type Act = (root: Stack, s: Slot, clause: string) => void;
const each = (root: Stack, s: Slot, f: (n: Text | Button) => void) => all(root, s).forEach(x => f(x.node));
const verbs: [name: string, match: RegExp, act: Act][] = [
  ["find", /\b(hard|harder|difficult|tricky|impossible) to (find|see|spot|click|tap)\b|\bbury|buried\b/, (r, s) => {
    const [n] = take(r, s);
    if (n) { n.size = 11; n.color = "faint"; if (n.type === "button") { n.background = "surface"; n.height = 24; delete n.fill; } r.children.push({ type: "stack", padding: 120, align: "end", children: [n] }); }
  }],
  ["hide", /\b(hide|remove|drop|delete|lose|without|get rid of|leave out|no)\b/, (r, s, c) => {
    const small = /\b(phones?|mobiles?|small)\b/.test(c), big = /\b(laptops?|desktops?|big|large|wide)\b/.test(c);
    if (small || big) each(r, s, n => { n.when = small ? { from: 600 } : { below: 900 }; }); else take(r, s);
  }],
  ["double", /\b(two|second|another|double|twice)\b/, (r, s) => { const [x] = all(r, s); if (x) x.parent.children.push(structuredClone(x.node)); }],
  ["far", /\b(far|away|apart|corner|other side|separate)\b/, (r, s) => { const [n] = take(r, s); if (n) r.children.unshift({ type: "row", justify: "end", children: [n] }); }],
  ["first", /\b(first|before|swap|on top|at the top)\b/, (r, s) => { const [x] = all(r, s); if (x) { x.parent.children.splice(x.parent.children.indexOf(x.node), 1); x.parent.children.unshift(x.node); } }],
  ["tiny", /\b(tiny|small(er)?|little|fine print|shrink|mini(scule)?)\b/, (r, s) => each(r, s, n => { n.size = 10; if (n.type === "button") { n.height = 26; delete n.fill; } })],
  ["huge", /\b(huge|big(ger)?|large(r)?|giant|enormous|massive)\b/, (r, s) => each(r, s, n => { n.size = s === "title" ? 60 : 30; if (n.type === "button") n.height = 90; })],
  ["faint", /\b(faint|gr[ea]y|pale|light|invisible|low contrast|transparent|blend)\b/, (r, s) => each(r, s, n => { n.color = "faint"; })],
  ["red", /\b(red|scary|danger(ous)?|alarming)\b/, (r, s) => each(r, s, n => { if (n.type === "button") { n.background = "danger"; n.color = "onDanger"; } else n.color = "danger"; })],
];
const whole: [match: RegExp, act: (root: Stack) => void][] = [
  [/\b(one|single|same) (line|row)\b|side by side|\bin a row\b/, r => {
    const parts = (["fee", "total", "pay", "cancel"] as const).flatMap(s => take(r, s));
    for (const p of parts) if (p.type === "button") delete p.fill;
    prune(r); r.children.push({ type: "row", gap: 8, align: "center", children: parts });
  }],
  [/\b(stack(ed)?|under each other|one column|on top of each other)\b/, r => walk(r, n => { if (n.type === "row") n.stackBelow = 10000; })],
  [/\b(roomy|spacious|airy|more space|spread out)\b/, r => { r.padding = 120; r.gap = 120; }],
  [/\b(compact|tight|dense)\b/, r => walk(r, n => { if (holds(n) && n.type !== "sidebar") { n.gap = 6; n.padding = Math.min(n.padding ?? 0, 12); } })],
];
export const phrases = ["hide", "tiny", "huge", "faint", "red", "far away", "hard to find", "two", "first", "on phones", "on laptops", "in one row", "stacked", "roomy", "compact", "say “your words”"];

/** Drops groups with nothing left in them. */
function prune(root: Stack): void { for (let again = true; again; ) { again = false; walk(root, (n, p) => { if (p && holds(n) && n.type !== "sidebar" && !n.children.length) { p.children.splice(p.children.indexOf(n), 1); again = true; } }); } }

export function draft(request: string, current: Screen): { screen: Screen; understood: boolean } {
  const screen = structuredClone(current), root = screen.root;
  let understood = false, text = request.toLowerCase(), act: (typeof verbs)[number] | undefined, slots: Slot[] = [];
  const said = /["“']([^"”]{1,80})["”']/.exec(request);
  if (said) {
    const [x] = all(root, "title");
    if (x && x.node.type === "text") x.node.text = said[1]!; else root.children.unshift({ type: "text", text: said[1]!, size: 24, color: "text", strong: true });
    text = text.replace(said[0].toLowerCase(), " "); understood = true;
  }
  for (const [match, f] of whole) if (match.test(text)) { f(root); text = text.replace(match, " "); understood = true; }
  for (const clause of text.split(/[,;.!]|\band\b|\bbut\b|\bthen\b/)) {
    const found = nouns.map(([s, m]) => ({ s, at: clause.search(m) })).filter(f => f.at >= 0).sort((a, b) => a.at - b.at).map(f => f.s), verb = verbs.find(([, m]) => m.test(clause));
    if (verb) act = verb;
    if (found.length) slots = found;
    if (act && (found.length || (verb && slots.length))) { // "Put Cancel far from Pay" moves Cancel only.
      for (const s of act[0] === "far" || act[0] === "first" ? slots.slice(0, 1) : slots) act[2](root, s, clause); understood = true; }
  }
  prune(root);
  return { screen, understood };
}

const inkOn: Record<Color, Color> = { surface: "text", panel: "text", primary: "onPrimary", danger: "onDanger", quiet: "onQuiet", text: "surface", muted: "surface", faint: "text", onPrimary: "text", onDanger: "text", onQuiet: "surface" };

/** Fixes what each finding names, and leaves the rest of the draft alone. */
export function repair(input: Screen, broken: readonly Broken[], tries: number): Screen {
  const screen = structuredClone(input), root = screen.root;
  const slotOf = (b: Broken) => b.fault.part as Exclude<Slot, "title"> | undefined;
  const buttons = (): Row => {
    const kids = [take(root, "pay")[0] ?? fresh("pay"), take(root, "cancel")[0] ?? fresh("cancel")];
    const row: Row = { type: "row", gap: 12, stackBelow: 480, children: kids };
    prune(root); root.children.push(row);
    return row;
  };
  for (const b of broken) {
    const s = slotOf(b);
    if ((b.promise === "present" || b.promise === "items") && s) {
      const have = all(root, s);
      have.slice(1).forEach(x => x.parent.children.splice(x.parent.children.indexOf(x.node), 1));
      if (have[0]) delete have[0].node.when;
      else if (s === "pay" || s === "cancel") { const mate = all(root, s === "pay" ? "cancel" : "pay")[0]; const n = fresh(s); if (mate) mate.parent.children.splice(mate.parent.children.indexOf(mate.node) + (s === "pay" ? 0 : 1), 0, n); else root.children.push(n); }
      else { const near = all(root, "total")[0] ?? all(root, "fee")[0] ?? all(root, "items")[0]; const at = near ? near.parent.children.indexOf(near.node) + (s === "total" || near.node.slot === "items" ? 1 : 0) : 0; (near?.parent ?? root).children.splice(at, 0, fresh(s)); }
      // The part may also sit in a group that hides.
      walk(root, n => { if (holds(n) && n.when && (all(n, s).length)) delete n.when; });
    }
    if (b.promise === "inside" || b.promise === "clear") {
      if (/below the bottom/.test(b.fault.why)) walk(root, n => {
        if (holds(n) && n.type !== "sidebar") { n.padding = Math.min(n.padding ?? 0, 16); n.gap = Math.min(n.gap ?? 0, 12); }
        if (n.type === "text") n.size = Math.min(n.size, 24); if (n.type === "button") { n.height = Math.min(n.height, 52); n.size = Math.min(n.size, 20); }
      });
      else walk(root, n => {
        if (n.type === "row") n.stackBelow = Math.max(n.stackBelow ?? 0, b.edge + 1);
        if (n.type === "sidebar" && n.width > 280) n.width = 280;
        if (n.type === "text") n.shrink = true;
      });
      if (tries > 1) walk(root, (n, p) => { if (p && n.type === "sidebar") p.children.splice(p.children.indexOf(n), 1); });
    }
    if (b.promise === "readable") walk(root, (n, p) => {
      if (n.type !== "text" && n.type !== "button") return;
      n.size = Math.max(n.size, 14);
      if (n.type === "button" && n.background === "faint") n.background = "quiet";
      let ground: Color = "surface";
      if (n.type === "button") ground = n.background; else walk(root, (g) => { if (holds(g) && g.background && contains(g, n)) ground = g.background; });
      if (b.fault.theme && (s ? isSlot(n, s) : n.type === "text" && n.text !== undefined) ) n.color = inkOn[ground];
      if (/cut in two/.test(b.fault.why) && tries > 1 && n.type === "text" && n.text !== undefined && p) p.children.splice(p.children.indexOf(n), 1);
      else if (/cut in two/.test(b.fault.why)) { if (p?.type === "row") p.stackBelow = Math.max(p.stackBelow ?? 0, b.edge + 1); if (n.size > 28) n.size = 28; }
    });
    if (b.promise === "fair" || b.promise === "balance") {
      const row = buttons(), [pay, cancel] = row.children as [Button, Button];
      for (const x of [pay, cancel]) { x.height = Math.min(64, Math.max(48, x.height)); x.fill = true; delete x.when; }
      cancel.size = Math.max(pay.size, cancel.size);
      if (cancel.background === "surface") { cancel.background = "quiet"; cancel.color = "onQuiet"; }
    }
    if (b.promise === "brand") for (const { node } of all(root, "pay")) { (node as Button).background = "primary"; node.color = "onPrimary"; }
    if (b.promise === "words" || b.promise === "onlyHost") take(root, "title");
  }
  prune(root);
  return screen;
}
const contains = (g: Node, n: Node): boolean => holds(g) && g.children.some(c => c === n || contains(c, n));

export class NotUnderstood extends Error {}
export const builtIn: Builder = async (ask: Ask) => {
  const last = ask.refused.at(-1);
  if (last) return { screen: repair(last.screen as Screen, last.broken, ask.refused.length), note: "Fixed what the findings named and kept the rest." };
  const d = draft(ask.request, ask.current);
  if (!d.understood) throw new NotUnderstood(`The built-in builder isn't an AI and didn't understand that. It knows: ${phrases.join(", ")}.`);
  return { screen: d.screen };
};
