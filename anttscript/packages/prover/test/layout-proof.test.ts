import { test } from "node:test";
import assert from "node:assert/strict";
import { goodScreen, layout, oneRowScreen, parseScreen, phases } from "anttscript-screen";
import type { Node, Order, Screen } from "anttscript-screen";
import { attacks, fine } from "../../screen/test/attacks.ts";
import { acceptProof, certifies, decode, encode, findCertificate, lin, proveLayout, usualAssumptions } from "../src/index.ts";

const random = (seed: number) => () => ((seed = (seed * 48271) % 2147483647) / 2147483647);
const order = (r: () => number): Order => ({ feeCents: Math.floor(r() * 9_000_000), items: Array.from({ length: Math.floor(r() * 4) }, () => ({ name: "Extraordinary wall lamp ".repeat(1 + Math.floor(r() * 9)).trim(), cents: Math.floor(r() * 9_000_000), quantity: 1 + Math.floor(r() * 3) })) });
/** Looks for a real order and width that break what was proved. */
function breaks(screen: Screen, tries: number, r: () => number): string | null {
  for (let i = 0; i < tries; i++) {
    const o = order(r), w = 320 + Math.floor(r() * 1601), phase = phases[i % 2]!;
    for (const b of layout(screen, w, o, phase).boxes) if (["fee", "total", "pay", "cancel"].includes(b.part ?? "") && (b.x < 0 || b.x + b.w > w || b.lines.at(-1)!.x + b.lines.at(-1)!.w > b.w)) return `${b.part} at ${w} with ${JSON.stringify(o)}`;
  }
  return null;
}

for (const [name, screen] of fine) test(`proves for any order: ${name}`, () => {
  const p = proveLayout(screen);
  assert.ok(p.ok, p.ok ? "" : p.why);
  assert.deepEqual(acceptProof(screen, p.proof), { ok: true, obligations: p.obligations });
  assert.equal(breaks(screen, 1500, random(3)), null);
});
test("won't prove a screen that loses a part", () => {
  assert.equal(proveLayout(oneRowScreen).ok, false);
  for (const [name, s, promise] of attacks) if (promise === "present" || name === "everything in one row") assert.equal(proveLayout((parseScreen(s) as { screen: Screen }).screen).ok, false, name);
});
test("finds what one order can't show: fine for the sample order, broken by a large one", () => {
  const s: Screen = structuredClone(goodScreen), row = s.root.children[1] as { children: Node[] };
  row.children = [{ type: "row", gap: 8, children: row.children.slice(1) }];
  const p = proveLayout(s);
  assert.equal(p.ok, false);
  assert.match(breaks(s, 5000, random(5)) ?? "", /total/);
});
test("a proof fits only the screen it was made for, and any change to it is refused", () => {
  const p = proveLayout(goodScreen);
  assert.ok(p.ok);
  assert.equal(acceptProof(oneRowScreen, p.proof).ok, false);
  assert.equal(acceptProof(goodScreen, "").ok, false);
  assert.equal(acceptProof(goodScreen, p.proof + p.proof).ok, false);
  assert.equal(acceptProof(goodScreen, "%%%").ok, false);
  const certs = [...decode(p.proof)];
  let refused = 0, tried = 0;
  certs.forEach((c, i) => c.forEach((_, j) => { const bad = structuredClone(certs); bad[i]!.splice(j, 1); tried++; if (!acceptProof(goodScreen, encode(bad)).ok) refused++; }));
  assert.ok(tried > 30); assert.equal(refused, tried, "dropping any fact breaks it");
});
test("negative or made-up multipliers are refused", () => {
  const o = { what: "x", facts: [lin(-1, { a: 1 }), lin(-1, { a: -1 })], opposite: lin(0) };
  const c = findCertificate(o)!;
  assert.ok(certifies(o, c));
  assert.equal(certifies(o, [[0, 1n]]), false); assert.equal(certifies(o, [[0, -1n], [1, -1n]]), false); assert.equal(certifies(o, [[9, 1n]]), false); assert.equal(certifies(o, []), false);
  assert.equal(findCertificate({ what: "x", facts: [lin(5, { a: 1 })], opposite: lin(0, { a: 1 }) }), null);
});
test("random screens: nothing proved is ever broken by a real order", () => {
  const r = random(11), pick = <T,>(...x: T[]): T => x[Math.floor(r() * x.length)]!;
  let proved = 0, not = 0;
  for (let i = 0; i < 160; i++) {
    const slots: Node[] = [{ type: "text", slot: "items", size: 16, color: "text", shrink: true }, { type: "text", slot: "fee", size: 16, color: "text", shrink: pick(true, false) }, { type: "text", slot: "total", size: pick(16, 24), color: "text", shrink: pick(true, false) },
      { type: "button", slot: "pay", size: 16, height: 48, background: "primary", color: "onPrimary", fill: pick(true, false) }, { type: "button", slot: "cancel", size: 16, height: 48, background: "quiet", color: "onQuiet", fill: pick(true, false) }];
    const group = (l: Node[], d: number): Node[] => { if (l.length < 2 || d > 2) return l; const at = 1 + Math.floor(r() * (l.length - 1)), box = (c: Node[]): Node => pick<Node>({ type: "row", gap: pick(0, 12), padding: pick(0, 10), stackBelow: pick(0, 480, 900, 5000), justify: pick("start", "center", "end", "between"), children: group(c, d + 1) }, { type: "stack", gap: 8, padding: pick(0, 16), align: pick("start", "center", "end"), children: group(c, d + 1) }); return [box(l.slice(0, at)), box(l.slice(at))]; };
    const s: Screen = { version: 1, root: { type: "stack", padding: pick(8, 24), children: group(slots, 0) } }, p = proveLayout(s, usualAssumptions);
    if (p.ok) { proved++; assert.equal(acceptProof(s, p.proof).ok, true); assert.equal(breaks(s, 250, r), null, JSON.stringify(s)); } else not++;
  }
  assert.ok(proved > 15 && not > 15, `${proved} proved, ${not} not`);
});
