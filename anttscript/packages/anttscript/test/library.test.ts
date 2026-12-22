// The library on its own: nothing in production, and early errors in development.
import { readFileSync } from "node:fs";
import * as library from "../src/index.ts";
import { test } from "node:test";
import assert from "node:assert/strict";
import * as prod from "../src/index.ts";
import * as dev from "../src/dev.ts";

test("development and production export the same names", () => {
  const extra = new Set(["PromiseBroken"]);
  assert.deepEqual(Object.keys(dev).filter(k => !extra.has(k)).sort(), Object.keys(prod).sort());
});
test("production promises do nothing, even when they are false", () => {
  prod.requires(false); prod.claim("no", false); prod.ensures<number>({ no: () => false }); prod.total(); prod.throwsOnlyIf(false); prod.assume("no", false);
  const o = { cents: 1 };
  assert.equal(prod.take(prod.once(o)), o);
  assert.equal(prod.lend(o, b => b.cents), 1);
});
test("development refuses a broken requires or claim", () => {
  assert.throws(() => dev.requires(false), dev.PromiseBroken);
  assert.throws(() => dev.claim("adds up", false), /adds up/);
});
test("development refuses a second use", () => {
  const p = dev.once({ cents: 1 });
  assert.deepEqual(dev.take(p), { cents: 1 });
  assert.throws(() => dev.take(p), /used already/);
});
test("a loan can be read and changed while it lasts, and not after", () => {
  const o = { list: [1, 2], when: new Date(0), map: new Map([["a", { n: 1 }]]) };
  let kept: any, item: any;
  const n = dev.lend(o, d => { kept = d; item = d.map.get("a"); d.list.push(3); d.map.get("a")!.n = 5; return d.list.length + d.when.getTime(); });
  assert.equal(n, 3); assert.deepEqual(o.list, [1, 2, 3]); assert.equal(o.map.get("a")!.n, 5);
  assert.throws(() => kept.list, /loan is over/);
  assert.throws(() => item.n, /loan is over/);
});
test("a loan can't be awaited", () => assert.throws(() => dev.lend({ n: 1 }, async d => d.n), /await/));

test("API.md lists every function there is", () => {
  const said = readFileSync(new URL("../../../API.md", import.meta.url), "utf8").split("**From `anttscript`:**")[1]!.split("\n")[0]!, listed = [...said.matchAll(/`(\w+)`/g)].map(m => m[1]).sort();
  assert.deepEqual(listed, Object.keys(library).sort());
});
