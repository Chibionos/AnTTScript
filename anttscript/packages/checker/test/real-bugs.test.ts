// The table of real bugs says only what its copies do.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { page, wrong } from "../../../examples/real-bugs/build.ts";

test("every real bug is caught before its fix and passes after it", () => assert.deepEqual(wrong, []));
test("the table of real bugs is up to date", () => assert.equal(readFileSync(join(import.meta.dirname, "../../../examples/real-bugs/README.md"), "utf8"), page));
// Three of them need jsdom, which doesn't start inside Bun.
if (!process.versions.bun) test("the fresh bugs too: caught before the fix, kept after it, and the table is up to date", () => {
  const r = spawnSync(process.execPath, [join(import.meta.dirname, "../../../examples/fresh-bugs/build.ts"), "--check"], { encoding: "utf8" });
  assert.equal(r.status, 0, r.stdout + r.stderr);
});
