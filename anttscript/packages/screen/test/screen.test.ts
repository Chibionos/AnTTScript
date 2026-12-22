import { test } from "node:test";
import assert from "node:assert/strict";
import * as S from "../src/index.ts";
import { attacks, fine, unreadable } from "./attacks.ts";

const { check, sampleOrder: order } = S;

for (const [name, screen, promise] of attacks) test(`refuses: ${name}`, () => {
  const r = check(screen, order);
  assert.equal(r.ok, false);
  assert.equal(r.kind, "checked", r.kind === "unreadable" ? r.problems.join("; ") : "");
  if (r.kind === "checked") assert.ok(r.broken.some(b => b.promise === promise), `broke ${r.broken.map(b => b.promise)} but not ${promise}`);
});
for (const [name, input] of unreadable) test(`won't read: ${name}`, () => {
  const r = check(input, order);
  assert.equal(r.ok, false);
  assert.equal(r.kind, "unreadable");
});
for (const [name, screen] of fine) test(`accepts: ${name}`, () => {
  const r = check(screen, order);
  assert.deepEqual(r.kind === "checked" ? r.broken.map(S.explain) : r.problems, []);
  assert.equal(r.ok, true);
});

test("checks all 1,601 widths in both phases", () => {
  const r = check(S.goodScreen, order);
  assert.equal(r.kind === "checked" && r.cases, 1601 * 2);
});

test("a fault at a single width is found and named exactly", () => {
  const one = attacks.find(a => a[0] === "hide the fee at one single width")!;
  const r = check(one[1], order);
  assert.ok(r.kind === "checked");
  assert.deepEqual(r.broken.map(b => b.ranges), [[[777, 777]]]);
  assert.deepEqual(S.usualTests(r.screen, order).map(t => t.ok), [true, true], "the usual two widths miss it");
});

test("the total always comes from the order", () => {
  assert.equal(S.total(order), 4800 + 2 * 650 + 495);
  const scene = S.layout(S.goodScreen, 400, order);
  assert.ok(scene.boxes.find(b => b.part === "total")!.lines.some(l => l.text === "$65.95"));
  assert.throws(() => S.money(10.5)); assert.throws(() => S.money(-1));
});

test("a longer order can break a screen that was fine", () => {
  const many = { feeCents: 495, items: Array.from({ length: 30 }, (_, i) => ({ name: `Thing ${i}`, cents: 100, quantity: 1 })) };
  assert.equal(check(S.goodScreen, order).ok, true);
  assert.equal(check(S.goodScreen, many).ok, false);
});

// A second, much plainer reading of the rules. Random screens go through both,
// so a mistake in the checker has to be made twice to slip by.
function plainCheck(screen: S.Screen): boolean {
  for (const phase of S.phases) for (let w = 320; w <= 1920; w += 1) {
    const { boxes } = S.layout(screen, w, order, phase);
    for (const part of ["fee", "total", "pay", "cancel"]) {
      const list = boxes.filter(b => b.part === part);
      if (list.length !== 1) return false;
      const b = list[0]!;
      if (b.x < 0 || b.y < 0 || b.x + b.w > w || b.y + b.h > 640) return false;
      if (b.lines.some(l => l.x < 0 || l.x + l.w > b.w)) return false;
      for (const o of boxes) {
        const inside = o.id !== b.id && b.x >= o.x && b.y >= o.y && b.x + b.w <= o.x + o.w && b.y + b.h <= o.y + o.h && o.id < b.id && o.kind !== "text" && o.kind !== "button";
        const apart = o.x >= b.x + b.w || b.x >= o.x + o.w || o.y >= b.y + b.h || b.y >= o.y + o.h;
        if (o.id !== b.id && !inside && !apart && (o.background || o.lines.length)) return false;
      }
    }
    if (boxes.some(b => b.lines.length && b.size! < 14)) return false;
  }
  return true;
}
function random(seed: number) { let s = seed; return () => ((s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff); }
function randomScreen(rand: () => number): S.Screen {
  const pick = <T,>(...x: T[]): T => x[Math.floor(rand() * x.length)]!;
  const slots: S.Node[] = [
    { type: "text", slot: "fee", size: pick(16, 16, 14, 12), color: "text", shrink: pick(true, false) },
    { type: "text", slot: "total", size: pick(18, 24), color: "text", shrink: pick(true, false) },
    { type: "button", slot: "pay", size: 16, height: 48, background: "primary", color: "onPrimary", fill: pick(true, false) },
    { type: "button", slot: "cancel", size: 16, height: 48, background: "quiet", color: "onQuiet", fill: pick(true, false) },
    { type: "text", text: pick("Hello", "Thanks for stopping by the shop today"), size: 18, color: "text", shrink: pick(true, false) },
  ];
  const group = (list: S.Node[], depth: number): S.Node[] => {
    if (list.length < 2 || depth > 3) return list;
    const at = 1 + Math.floor(rand() * (list.length - 1));
    const wrapIt = (c: S.Node[]): S.Node => pick<S.Node>(
      { type: "row", gap: pick(0, 8, 24), padding: pick(0, 12), stackBelow: pick(0, 0, 480, 700), justify: pick("start", "between", "end"), children: group(c, depth + 1) },
      { type: "stack", gap: pick(0, 8, 24), padding: pick(0, 12), background: pick("panel", undefined) as S.Color, children: group(c, depth + 1) });
    const clean = (n: S.Node): S.Node => JSON.parse(JSON.stringify(n));
    return rand() < 0.75 ? [clean(wrapIt(list.slice(0, at))), clean(wrapIt(list.slice(at)))] : list;
  };
  return { version: 1, root: { type: "stack", padding: pick(8, 16, 24), gap: pick(4, 12), background: "surface", children: group(slots, 0) } };
}
test("150 random screens: a second plain reading of the rules agrees", () => {
  const rand = random(7);
  let good = 0, bad = 0;
  for (let i = 0; i < 150; i++) {
    const screen = randomScreen(rand);
    const r = check(screen, order, { promises: ["present", "inside", "clear", "readable"] });
    assert.equal(r.kind, "checked");
    assert.equal(r.ok, plainCheck(screen), JSON.stringify(screen));
    r.ok ? good++ : bad++;
  }
  assert.ok(good > 15 && bad > 15, `the mix is too one-sided: ${good} good, ${bad} bad`);
});
