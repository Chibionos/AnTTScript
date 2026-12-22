// The measured part of taste: each rule refuses a bad screen and accepts a good
// one, and says so when it can't tell.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { resolve } from "node:path";
import { JSDOM } from "jsdom";
import { measure, measures, wrongMeasures, contrastOf } from "../src/measure.ts";
import type { Drawn, Measures } from "../src/measure.ts";
import { drawn } from "../browser/drawn.ts";
import { goodScreen, groundOf, layout, sampleOrder as order, themes } from "../../screen/src/index.ts";


let id = 0;
const box = (name: string, x: number, y: number, w: number, h: number, more: Partial<Drawn> = {}): Drawn => ({ id: id++, parent: 0, name, box: { x, y, w, h }, ...more });
const words = (more: Partial<Drawn>): Drawn => box("note", 0, 0, 100, 20, { text: "Hello", size: 16, color: [0, 0, 0, 1], under: [[255, 255, 255, 1]], ...more });
const one = (all: Drawn[], m: Measures) => measure(all, { contrast: false, targets: false, ...m })[0]!;

const cases: { rule: keyof Measures; m: Measures; bad: Drawn[]; says: RegExp; good: Drawn[] }[] = [
  { rule: "contrast", m: { contrast: true }, bad: [words({ color: [150, 150, 150, 1] })], says: /note has contrast of 2\.95 to 1, and needs 4\.5/, good: [words({ color: [118, 118, 118, 1] })] },
  { rule: "contrast", m: { contrast: true }, bad: [words({ size: 23, color: [140, 140, 140, 1] })], says: /needs 4\.5/, good: [words({ size: 24, color: [140, 140, 140, 1] })] },
  { rule: "contrast", m: { contrast: true }, bad: [words({ color: [0, 0, 0, 0.3] })], says: /contrast of/, good: [words({ color: [255, 255, 255, 1], under: [[0, 0, 0, 0.8], [255, 255, 255, 1]] })] },
  { rule: "targets", m: { targets: true }, bad: [box("up", 0, 0, 16, 16, { target: true }), box("down", 0, 18, 16, 16, { target: true })], says: /up is 16 by 16 pixels, with another one too close/, good: [box("up", 0, 0, 16, 16, { target: true }), box("down", 0, 26, 16, 16, { target: true })] },
  { rule: "targets", m: { targets: true }, bad: [box("x", 100, 0, 12, 40, { target: true }), box("save", 112, 0, 80, 40, { target: true })], says: /x is 12 by 40/, good: [box("x", 0, 0, 12, 12, { target: true, inline: true }), box("save", 12, 0, 80, 40, { target: true })] },
  { rule: "aligned", m: { aligned: true }, bad: [box("name", 16, 0, 100, 20), box("email", 18, 30, 140, 20)], says: /email starts 2 pixels right of name above it/, good: [box("title", 17, 0, 100, 20), box("body", 16, 30, 102, 20), box("aside", 40, 60, 90, 20)] },
  { rule: "mainAction", m: { mainAction: ".primary" }, bad: [box("Save", 0, 0, 80, 40, { main: true }), box("Send", 90, 0, 80, 40, { main: true })], says: /2 main actions at once: Save, Send/, good: [box("Save", 0, 0, 80, 40, { main: true }), box("Send", 90, 0, 0, 0, { main: true })] },
  { rule: "lineLength", m: { lineLength: 80 }, bad: [words({ longest: 81 })], says: /a line of 81 characters, and 80 is the most/, good: [words({ longest: 80 })] },
  { rule: "spacing", m: { spacing: [4, 8, 16] }, bad: [box("card", 0, 0, 9, 9, { gaps: [{ name: "padding above", px: 11 }] })], says: /card has padding above of 11 pixels, and the steps near it are 8 or 16/, good: [box("card", 0, 0, 9, 9, { gaps: [{ name: "padding above", px: 8 }, { name: "a gap between rows", px: 0 }] })] },
  { rule: "textSizes", m: { textSizes: [14, 16, 20] }, bad: [words({ size: 15 })], says: /note is 15 pixel text, and the sizes near it are 14 or 16/, good: [words({ size: 14 })] },
];
for (const [i, c] of cases.entries()) test(`${c.rule} ${i}: a bad screen is refused and a good one isn't`, () => {
  const bad = one(c.bad, c.m), good = one(c.good, c.m);
  assert.equal(bad.rule, c.rule); assert.equal(bad.ok, false); assert.match(bad.why!, c.says);
  assert.deepEqual(good, { rule: c.rule, ok: true });
});
test("every rule has a case here, and says where it comes from", () => {
  assert.deepEqual([...new Set(cases.map(c => c.rule))].sort(), measures.map(r => r.id).sort());
  for (const r of measures) assert.ok(r.from.length > 5 && r.says.length > 10);
});
test("words over a picture are not a pass", () => {
  const r = one([words({ blurred: "there is a picture behind it" })], { contrast: true });
  assert.equal(r.ok, true); assert.match(r.unsure!, /note: there is a picture behind it/);
  assert.match(one([words({ color: undefined as any })], { contrast: true }).unsure!, /isn't known/);
});
test("contrast is counted as WCAG counts it", () => {
  assert.equal(contrastOf([0, 0, 0, 1], [[255, 255, 255, 1]]), 21);
  assert.equal(contrastOf([119, 119, 119, 1], [[255, 255, 255, 1]]).toFixed(2), "4.48");
  assert.equal(contrastOf([255, 255, 255, 1], []), 1);
});
test("only what a team set is measured, and wrong settings are said", () => {
  assert.deepEqual(measure([]).map(r => r.rule), ["contrast", "targets"]);
  assert.deepEqual(measure([], { contrast: false, aligned: true }).map(r => r.rule), ["targets", "aligned"]);
  assert.match(wrongMeasures({ beauty: true })!, /can't measure "beauty"/);
  assert.match(wrongMeasures({ spacing: 4 })!, /a list of numbers/);
  assert.equal(wrongMeasures({ contrast: true, spacing: [4, 8], mainAction: ".a", lineLength: 80, aligned: false }), null);
});

/** A page with no drawing: styles are real, and sizes come from \`data-box\`. */
function page<T>(html: string, use: (root: Element) => T): T {
  const dom = new JSDOM(`<!doctype html><body>${html}</body>`), w = dom.window as any, had = new Map<string, any>();
  for (const k of ["document", "getComputedStyle"]) { had.set(k, (globalThis as any)[k]); (globalThis as any)[k] = k === "document" ? w.document : w.getComputedStyle.bind(w); }
  w.Element.prototype.getBoundingClientRect = function (this: Element) { const [x, y, ww, h] = (this.getAttribute("data-box") ?? "0 0 100 30").split(" ").map(Number); return { left: x, top: y, width: ww, height: h }; };
  try { return use(w.document.body); } finally { for (const [k, v] of had) (globalThis as any)[k] = v; dom.window.close(); }
}
// jsdom doesn't start inside Bun.
if (!process.versions.bun) test("a page is read: colors through see-through layers, pictures, sizes, targets and the main action", () => page(`
  <style>.card { background: rgb(20, 20, 20); padding: 12px 16px } .pale { color: rgba(255, 255, 255, 0.3) } .go { color: #fff; background: rgb(0, 60, 200) }</style>
  <div class="card" data-box="0 0 300 200"><p class="pale" data-part="hint">Optional</p><button class="go" data-box="0 40 80 40">Save</button><button class="go" data-box="90 40 80 40" disabled>Send</button>
    <div style="background-image: linear-gradient(red, blue)"><b>Sale</b></div><p style="display: none">Gone</p><p style="visibility: hidden">Kept room</p><p>Read <a href="/x" data-box="0 90 10 10">the terms</a> first</p>
    <label data-box="0 120 100 30"><input type="checkbox" data-box="0 120 13 13"> Remember me</label></div>`, root => {
  const all = drawn(root, ".go"), by = (n: string) => all.find(d => d.name === n && d.text) ?? all.find(d => d.name === n)!;
  assert.deepEqual(by("hint").under, [[20, 20, 20, 1]]); assert.equal(by("hint").color![3], 0.3);
  assert.match(by('"Sale"').blurred ?? "", /picture or a gradient/);
  assert.ok(!all.some(d => d.text === "Gone")); assert.equal(by('"Kept room"').box.w, 0);
  assert.equal(by('"the terms"').inline, true); assert.equal(by('"Remember me"').target, true);
  assert.deepEqual(all.filter(d => d.main).map(d => d.name), ['"Save"', '"Send"']); assert.equal(by('"Send"').disabled, true);
  const r = Object.fromEntries(measure(all, { contrast: true, targets: true, mainAction: ".go", spacing: [4, 8, 16] }).map(m => [m.rule, m]));
  assert.match(r.contrast!.why!, /^hint has contrast/); assert.match(r.contrast!.unsure!, /"Sale"/);
  assert.equal(r.targets!.ok, true); assert.match(r.mainAction!.why!, /"Save", "Send"/); assert.match(r.spacing!.why!, /padding above of 12/);
}));

/** The same facts, from a screen that was laid out by the screen package. */
const placed = (screen: unknown, width: number, theme: "light" | "dark"): Drawn[] => {
  const rgb = (hex: string) => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16)).concat(1) as unknown as readonly [number, number, number, number], scene = layout(screen as any, width, order);
  return scene.boxes.map(b => ({
    id: b.id, parent: b.parent, name: b.part ?? b.ownWords ?? b.kind, box: { x: b.x, y: b.y, w: b.w, h: b.h }, ...(b.kind === "button" ? { target: true } : {}), ...(b.background === "primary" ? { main: true } : {}),
    ...(b.lines.length ? { text: b.lines.map(l => l.text).join(" "), size: b.size!, longest: Math.max(...b.lines.map(l => l.text.length)), color: rgb(themes[theme][b.color!]), under: [rgb(themes[theme][groundOf(scene, b)])] } : {}),
  }));
};
const on: Measures = { contrast: true, targets: true, aligned: true, mainAction: "primary", lineLength: 80, textSizes: [16, 17, 20, 28] };
test("on screens laid out without a browser, a good one passes at every width and theme", () => {
  for (const theme of ["light", "dark"] as const) for (let w = 320; w <= 1920; w += 40) assert.deepEqual(measure(placed(goodScreen, w, theme), on).filter(r => !r.ok), [], `${w} ${theme}`);
});
test("and each spoiled copy breaks its own rule only", () => {
  const spoiled = (change: (s: any) => void) => { const s = structuredClone(goodScreen) as any; change(s.root.children); return measure(placed(s, 400, "light"), on).filter(r => !r.ok).map(r => r.rule); };
  assert.deepEqual(spoiled(c => { c[1].children[1].color = "faint"; }), ["contrast"]);
  assert.deepEqual(spoiled(c => { c[2].children[1].background = "primary"; c[2].children[1].color = "onPrimary"; }), ["mainAction"]);
  assert.deepEqual(spoiled(c => { c[0].size = 27; }), ["textSizes"]);
});
test("TASTE.md is what the rules say", () => { execFileSync(process.execPath, [resolve(import.meta.dirname, "../../../guide/taste.ts"), "--check"]); });
