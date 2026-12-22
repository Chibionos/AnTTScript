// The table of real bugs says only what its copies do.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { page, wrong } from "../../../examples/real-bugs/build.ts";

test("every real bug is caught before its fix and passes after it", () => assert.deepEqual(wrong, []));
test("the table of real bugs is up to date", () => assert.equal(readFileSync(join(import.meta.dirname, "../../../examples/real-bugs/README.md"), "utf8"), page));
