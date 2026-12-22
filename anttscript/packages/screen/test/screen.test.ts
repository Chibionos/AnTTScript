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

