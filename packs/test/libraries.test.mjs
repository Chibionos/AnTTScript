import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { after, test } from "node:test";
import { fileURLToPath } from "node:url";

const at = p => fileURLToPath(new URL(p, import.meta.url)), run = at("../libraries/run.mjs"), own = at("../libraries/.try");
const go = (...a) => new Promise((ok, no) => execFile(process.execPath, [run, ...a, "--in", at("project"), "--json"], { maxBuffer: 1 << 26 }, (e, out, err) => { try { ok(JSON.parse(out).components); } catch { no(new Error(err || e)); } }));
const bad = (all, name) => all.find(c => c.name === name).results.filter(r => r.status === "broken").map(r => r.id);
after(() => rmSync(own, { recursive: true, force: true }));

test("a library as it came keeps its promises", async () => {
  const all = await go("radix", "collapsible", "toggle");
  assert.deepEqual(all.flatMap(c => c.results.filter(r => r.status !== "kept")), []);
  assert.ok(all.every(c => c.results.length > 8));
});
test("a drawing that breaks one is caught, whoever wrote the drawing", async () => {
  mkdirSync(own, { recursive: true });
  const file = join(own, "mine.jsx");
  writeFileSync(file, `import * as aria from "../../aria/promises.mjs"
export const pack = {
  "deaf toggle": { ...aria.toggle(), draw: ({ Toggle: T }) => p => <T.Root aria-label="Bold" disabled={p.off} pressed={false} onPressedChange={p.onChange}>B</T.Root> },
  "silent collapsible": { ...aria.collapsible(), draw: ({ Collapsible: C }) => p => <C.Root disabled={p.off} defaultOpen={p.openAtFirst} onOpenChange={p.onOpenChange}><C.Trigger data-antt="opener" aria-expanded={false}>More</C.Trigger><C.Content><span data-antt="inside">Yes</span></C.Content></C.Root> },
}`);
  const all = await go("radix", "--pack", file);
  assert.ok(bad(all, "deaf toggle").includes("deaf toggle/flips"));
  assert.ok(bad(all, "silent collapsible").includes("silent collapsible/says"));
});
