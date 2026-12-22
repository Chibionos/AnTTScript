import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { JSDOM } from "jsdom";
import type { AnttReport } from "anttscript-checker";
import { allowed } from "../src/background.ts";
import { start } from "../src/content.ts";
import { diffId, pullPage, reportUrl, rowFor } from "../src/github.ts";

const file = "examples/shop/src/Checkout.contract.ts", id = `diff-${createHash("sha256").update(file).digest("hex")}`, sha = "a".repeat(40);
const evil = `<img src=x onerror=alert(1)>`;
const report: AnttReport = { version: 1, base: "b".repeat(40), head: sha, browser: true, broken: 1, needsApproval: 1, notChecked: 0, behavior: [], problems: [{ file: "a.ts", line: 3, message: evil }],
  contracts: [{ file, problems: [], styles: [{ part: "pay", line: 16, ok: true, say: "exact" }], layout: [{ promise: "cancelVisible", line: 24, ok: false, widths: 1601, say: "breaks at 320 to 437 px" }],
    looks: [{ look: "ready", theme: "light", width: 320, line: 10, status: "changed", changedPixels: 59, before: "before-x.png", after: "after-x.png", diff: "diff-x.png" }, { look: evil, theme: "light", width: 320, line: 11, status: "same", changedPixels: 0, before: null, after: "after-y.png", diff: null }] }] };

// Two shapes of GitHub's diff table, written by hand from what is publicly known of them.
const older = (n: number, added = true) => `<tr><td class="blob-num ${added ? "blob-num-addition empty-cell" : "blob-num-context"}" ${added ? "" : `data-line-number="${n - 1}"`}></td><td id="${id}R${n}" class="blob-num ${added ? "blob-num-addition" : ""}" data-line-number="${n}"></td><td class="blob-code">code ${n}</td></tr>`;
const newer = (n: number) => `<tr><td data-line-number="${n + 40}" data-diff-side="left"></td><td>old</td><td data-line-number="${n}" data-diff-side="right"></td><td>code ${n}</td></tr>`;
const doc = (row: (n: number) => string, lines = [10, 11, 16, 24]) => new JSDOM(`<body data-sha="${sha}"><div id="${id}"><table><tbody>${lines.map(row).join("")}</tbody></table></div></body>`).window.document;
const serve = (asked: string[] = []) => async (url: string) => { asked.push(url); return url.endsWith("report.json") ? { status: 200, text: JSON.stringify(report) } : { status: 200, data: "data:image/png;base64,AAAA" }; };
const at = () => "https://github.com/o/r/pull/7/files";
const settle = () => new Promise(r => setTimeout(r, 20));

test("knows a pull request page and nothing else", () => {
  assert.deepEqual(pullPage("https://github.com/o/r/pull/7/files#x"), { repo: "o/r", pr: 7 });
  for (const u of ["https://github.com/o/r/issues/7", "https://github.com.evil.test/o/r/pull/7", "https://github.com/o/r/pull/7x"]) assert.equal(pullPage(u), null);
});
test("asks GitHub for report files only", () => {
  assert.ok(allowed(reportUrl({ repo: "o/r", pr: 7 }, "report.json"))); assert.ok(allowed(reportUrl({ repo: "o/r", pr: 7 }, "after-x.png")));
  for (const u of ["https://github.com/o/r/raw/refs/heads/main/secrets.json", "https://github.com/o/r/raw/refs/heads/antt/pr-7/../../main/x.png", "https://evil.test/report.json", "https://github.com/settings"]) assert.equal(allowed(u), false, u);
});
test("GitHub's name for a file's diff", async () => assert.equal(await diffId(file), id));
for (const [name, row] of [["older", older], ["newer", newer]] as const) test(`puts each result under its own line, on the ${name} page`, async () => {
  const d = doc(row), app = start(d, serve(), at);
  assert.equal(await app.look(), 4); await settle();
  const under = (n: number) => rowFor(d, id, n)!.nextElementSibling!.querySelector("div")!.shadowRoot!;
  assert.match(under(10).textContent!, /ready.*Changed, 59 pixels.*Before.*After.*Difference/s);
  assert.equal(under(10).querySelectorAll("img").length, 3);
  assert.match(under(24).textContent!, /cancelVisible Broken: breaks at 320 to 437 px/);
  await app.look();
  assert.equal(d.querySelectorAll("tr[data-antt]").length, 4, "looking again adds nothing twice");
});
test("an old line with the same number is not mistaken for the new one", () => {
  const d = new JSDOM(`<div id="${id}"><table><tr><td class="blob-num-deletion" data-line-number="10"></td></tr></table></div>`).window.document;
  assert.equal(rowFor(d, id, 10), null);
});
test("the panel has everything when the diff has nothing", async () => {
  const d = doc(older, []), app = start(d, serve(), at);
  assert.equal(await app.look(), 0);
  const root = d.querySelector('[data-antt="panel"]')!.shadowRoot!, box = root.querySelector("details")!;
  assert.match(box.querySelector("summary")!.textContent!, /1 broken/);
  box.open = true; box.dispatchEvent(new (d.defaultView as any).Event("toggle")); await settle();
  assert.equal(box.querySelectorAll("h3")[0]!.textContent, file);
  const text = [...box.querySelectorAll(".in > div")].map(e => e.shadowRoot!.textContent).join();
  assert.match(text, /cancelVisible/); assert.ok(text.includes(evil), "shown as words");
  assert.ok(![...box.querySelectorAll(".in > div")].some(e => e.shadowRoot!.querySelector("img[src=x]")), "never as markup");
});
test("says when the report is about an older commit", async () => {
  const d = doc(older); d.body.removeAttribute("data-sha"); await start(d, serve(), at).look();
  assert.match(d.querySelector('[data-antt="panel"]')!.shadowRoot!.textContent!, /older commit/);
});
test("no report, no access or another page: nothing is added", async () => {
  for (const [get, where] of [[async () => ({ status: 404 }), at], [async () => { throw new Error("offline"); }, at], [async () => ({ status: 200, text: "<html>" }), at], [serve(), () => "https://github.com/o/r"]] as const) { const d = doc(older); assert.equal(await start(d, get as any, where).look(), 0); assert.equal(d.querySelectorAll("[data-antt]").length, 0); }
});
test("leaving the pull request takes everything away", async () => {
  let url = at(); const d = doc(older), app = start(d, serve(), () => url);
  await app.look(); url = "https://github.com/o/r"; await app.look();
  assert.equal(d.querySelectorAll("[data-antt]").length, 0);
});
