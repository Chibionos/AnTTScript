import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { postComment, pushReport, readReport, setStatus, verdict } from "../src/index.ts";
import type { AnttReport } from "../src/index.ts";

const sha = "a".repeat(40), t = { repo: "o/r", pr: 7, sha };
const report = (more: Partial<AnttReport> = {}): AnttReport => ({ version: 1, base: "b".repeat(40), head: sha, browser: true, behavior: [], problems: [], broken: 0, needsApproval: 1, notChecked: 0,
  contracts: [{ file: "Pay.contract.ts", layout: [], styles: [], problems: [], looks: [{ look: "ready", theme: "light", width: 320, line: 9, status: "changed", changedPixels: 5, before: "before-x.png", after: "after-x.png", diff: "diff-x.png" }] }], ...more });
function folder(r: unknown, files = ["before-x.png", "after-x.png", "diff-x.png"]) {
  const d = mkdtempSync(join(tmpdir(), "antt-test-"));
  writeFileSync(join(d, "report.json"), JSON.stringify(r)); for (const f of files) writeFileSync(join(d, f), "png");
  return d;
}
const fake = (reviews: object[], calls: [string, string, any][] = [], comments: object[] = []) => async (method: string, path: string, body?: unknown) => {
  calls.push([method, path, body]);
  if (path.includes("/reviews")) return reviews; if (path.includes("/commits")) return [{ author: { login: "dev" }, committer: { login: "web-flow" } }];
  if (path.includes("/comments") && method === "GET") return comments; if (path.endsWith("/pulls/7")) return { user: { login: "dev" }, head: { sha } }; return {};
};
const yes = (login: string) => ({ state: "APPROVED", commit_id: sha, user: { login, type: "User" } });

test("a report about another commit, or with odd files, is refused", () => {
  for (const [r, files, why] of [
    [report({ head: "c".repeat(40) }), undefined, /another commit/], [report(), ["before-x.png"], /doesn't have/], [report(), ["a b;rm.png"], /aren't what/], [{ version: 9 }, [], /can't be read/],
  ] as const) { const d = folder(r, files as string[] | undefined); assert.throws(() => readReport(d, sha), why); rmSync(d, { recursive: true }); }
});
test("the report branch always holds exactly one commit", () => {
  const d = folder(report()), remote = mkdtempSync(join(tmpdir(), "antt-remote-"));
  execFileSync("git", ["init", "-q", "--bare", remote]);
  for (let i = 0; i < 2; i++) pushReport(d, readReport(d, sha).pictures, t, remote);
  assert.equal(execFileSync("git", ["-C", remote, "rev-list", "--count", "antt/pr-7"], { encoding: "utf8" }).trim(), "1");
  assert.match(execFileSync("git", ["-C", remote, "ls-tree", "--name-only", "antt/pr-7"], { encoding: "utf8" }), /after-x\.png/);
  rmSync(d, { recursive: true }); rmSync(remote, { recursive: true });
});
test("a changed picture stays pending until another person approves this commit", async () => {
  assert.equal((await setStatus(fake([]), t, report(), [])).state, "pending");
  assert.equal((await setStatus(fake([yes("dev")]), t, report(), [])).state, "pending");
  assert.equal((await setStatus(fake([yes("robot")]), t, report(), ["robot"])).state, "pending");
  assert.equal((await setStatus(fake([yes("maya")]), t, report(), [])).state, "success");
});
test("approval can't excuse a broken promise or a missing browser", () => {
  assert.equal(verdict(report({ broken: 1 }), "maya").state, "failure");
  assert.equal(verdict(report({ browser: false, needsApproval: 0 }), "maya").state, "failure");
});
test("one comment, updated in place, and never someone else's", async () => {
  const first: [string, string, any][] = [], again: typeof first = [], copy: typeof first = [];
  await postComment(fake([], first), t, report());
  assert.equal(first.at(-1)![0], "POST"); assert.match(first.at(-1)![2].body, /raw\/refs\/heads\/antt\/pr-7\/after-x\.png/);
  await postComment(fake([], again, [{ id: 5, user: { type: "Bot" }, body: "<!-- anttscript-report -->old" }]), t, report());
  assert.deepEqual(again.at(-1)!.slice(0, 2), ["PATCH", "/repos/o/r/issues/comments/5"]);
  await postComment(fake([], copy, [{ id: 6, user: { type: "User" }, body: "<!-- anttscript-report -->fake" }]), t, report());
  assert.equal(copy.at(-1)![0], "POST");
});
