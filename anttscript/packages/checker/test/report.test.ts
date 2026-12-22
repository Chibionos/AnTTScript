import { test } from "node:test";
import assert from "node:assert/strict";
import { PNG } from "pngjs";
import { approvedBy, comment, compareAll, comparePictures, fileReport, finish, headline, html, verdict } from "../src/index.ts";
import type { ContractResult, Review } from "../src/index.ts";

const picture = (paint: (x: number, y: number) => number[] = () => [31, 63, 214, 255], w = 20, h = 10) => {
  const p = new PNG({ width: w, height: h });
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) p.data.set(paint(x, y), (y * w + x) * 4);
  return PNG.sync.write(p);
};
const result = (png: Buffer, more: Partial<ContractResult> = {}): ContractResult => ({ file: "a/Pay.contract.ts", layout: [], styles: [], problems: [], shots: [{ look: "ready", theme: "light", width: 320, line: 9, png }], ...more });
const make = (head: ContractResult, base: ContractResult | null, again = base) => {
  const files: string[] = [];
  const f = fileReport(head, base, again, n => files.push(n));
  return { r: finish({ base: "b", head: "h", browser: true, contracts: [f], behavior: [], problems: [] }), files };
};

test("something that couldn't be checked is never called a pass", () => {
  const r = finish({ base: null, head: null, browser: true, contracts: [], behavior: [{ file: "a.ts", line: 1, about: "f", promise: "x", status: "not checked", cases: 0, all: false, why: "no" }], problems: [], assumed: [{ file: "a.ts", line: 2, about: "f", reason: "<b>sorted</b>" }] });
  assert.match(headline(r), /isn't a pass/); assert.equal(verdict(r, "someone").state, "failure");
  assert.match(comment(r, () => null), /Taken as true/); assert.doesNotMatch(html(r), /<b>sorted/);
});
test("a drawing that didn't change is the same", () => {
  assert.equal(comparePictures(picture(), picture()).changed, 0);
  assert.equal(headline(make(result(picture()), result(picture())).r), "Every promise was kept, and no picture changed");
});
test("one pixel off by one shade is a change", () => {
  const d = comparePictures(picture(), picture((x, y) => (x === 3 && y === 3 ? [31, 63, 215, 255] : [31, 63, 214, 255])));
  assert.equal(d.changed, 1); assert.ok(d.diff); assert.deepEqual(d.box, { left: 3, right: 16, top: 3, bottom: 6 });
});
test("a different size is a change", () => assert.equal(comparePictures(picture(), picture(undefined, 20, 11)).changed, 20));
test("a changed or new look waits for a person", () => {
  const changed = make(result(picture(() => [0, 0, 0, 255])), result(picture()));
  assert.equal(changed.r.needsApproval, 1); assert.equal(changed.r.broken, 0); assert.equal(changed.files.length, 3);
  assert.equal(make(result(picture()), null).r.contracts[0]!.looks[0]!.status, "new");
});
test("a removed look is reported too", () => {
  const r = make({ ...result(picture()), shots: [] }, result(picture())).r;
  assert.equal(r.contracts[0]!.looks[0]!.status, "removed"); assert.equal(r.needsApproval, 1);
});
test("a deleted or renamed contract is reported with every look it had", () => {
  const kept = { ...result(picture()), file: "a/Cart.contract.ts" }, old = [kept, result(picture())];
  const run = (now: ContractResult[]) => finish({ base: "b", head: "h", browser: true, contracts: compareAll(now, old, old, () => {}), behavior: [], problems: [] });
  const deleted = run([kept]), last = run([]), renamed = run([kept, { ...result(picture()), file: "a/Payment.contract.ts" }]);
  assert.deepEqual(deleted.contracts.map(c => [c.file, c.looks[0]!.status]), [["a/Cart.contract.ts", "same"], ["a/Pay.contract.ts", "removed"]]);
  assert.deepEqual([deleted, last, renamed].map(r => r.needsApproval), [1, 2, 2]);
  assert.equal(verdict(deleted, null).state, "pending");
});
test("a base that can't be drawn twice alike is broken, not compared", () => {
  const r = make(result(picture()), result(picture()), result(picture(() => [1, 1, 1, 255]))).r;
  assert.equal(r.contracts[0]!.looks[0]!.status, "unstable"); assert.equal(r.broken, 1);
});
test("no browser is never a pass", () => {
  const r = finish({ base: null, head: null, browser: false, contracts: [], behavior: [], problems: [] });
  assert.match(headline(r), /isn't a pass/); assert.equal(r.notChecked, 1);
});
test("names from the code can't inject markup", () => {
  const evil = `"><img src=x onerror=alert(1)>`;
  const r = make(result(picture(() => [0, 0, 0, 255]), { problems: [evil], layout: [{ promise: evil, line: 1, look: evil, theme: "light", ok: false, ranges: [[320, 437]], widths: 1601, sizes: {} }] }), result(picture())).r;
  for (const out of [comment(r, n => `https://x/${n}`), html(r)]) assert.ok(!out.includes("<img src=x"), out);
  assert.match(comment(r, () => null), /320 to 437 px/);
});

const pr = { headSha: "new", authors: ["Dev"], agents: ["helper-ai"] };
const review = (login: string, state = "APPROVED", commit_id = "new", type = "User"): Review => ({ state, commit_id, user: { login, type } });
test("approval needs another person, on the latest commit", () => {
  assert.equal(approvedBy([review("Maya")], pr), "Maya");
  assert.equal(approvedBy([review("dev")], pr), null, "the author");
  assert.equal(approvedBy([review("Helper-AI")], pr), null, "a listed agent");
  assert.equal(approvedBy([review("x[bot]", "APPROVED", "new", "Bot")], pr), null, "a bot");
  assert.equal(approvedBy([review("Maya", "APPROVED", "old")], pr), null, "an older commit");
  assert.equal(approvedBy([review("Maya"), review("Maya", "DISMISSED")], pr), null, "a dismissed review");
  assert.equal(approvedBy([review("Maya"), review("Sam", "CHANGES_REQUESTED")], pr), null, "someone said no");
  assert.equal(approvedBy([review("Maya"), review("Maya", "COMMENTED")], pr), "Maya", "a later comment");
  assert.equal(approvedBy([], pr), null);
});
