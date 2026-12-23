import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { availableParallelism } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { fileURLToPath } from "node:url";
import { shapes } from "../lib/shape.mjs";
import { breaks, onPurpose } from "./edits.mjs";

const at = p => fileURLToPath(new URL(p, import.meta.url)), project = at("project"), ui = join(project, "src/components/ui"), pack = at("../shadcn/antt.mjs");
const run = (folder, ...names) => new Promise((ok, no) => execFile(process.execPath, [pack, ...names, "--ui", folder, "--json"], { cwd: project, maxBuffer: 1 << 26 }, (e, out, err) => { try { ok(JSON.parse(out)); } catch { no(new Error(err || e)); } }));
const bad = r => r.components.flatMap(c => c.results.filter(x => x.status === "broken")), ids = r => bad(r).map(x => x.id);
let asItCame;
before(async () => { asItCame = await run(ui); });
after(() => rmSync(join(project, ".antt"), { recursive: true, force: true }));

test("shadcn's own copies: everything that breaks is known, and nothing is left out in silence", () => {
  const all = asItCame.components;
  assert.ok(all.length >= 18, `${all.length} components`);
  assert.deepEqual(all.filter(c => c.changed.length), []);
  assert.deepEqual(bad(asItCame).filter(x => x.whose !== "shadcn").map(x => x.id), []);
  assert.deepEqual(all.flatMap(c => c.results.filter(x => x.status === "not checked").map(x => `${c.name}: ${x.why}`)), []);
});

/** Each edit in a folder of its own, a few at a time. */
async function each(edits, use) {
  let next = 0;
  const wrong = [];
  await Promise.all(Array.from({ length: Math.max(2, availableParallelism() >> 1) }, async () => {
    while (next < edits.length) {
      const n = next++, [name, what, find, put, expect] = edits[n], dir = join(project, ".antt", `edit-${use.name}-${n}`), file = join(dir, `${name}.tsx`);
      mkdirSync(dir, { recursive: true }); cpSync(ui, dir, { recursive: true });
      const text = readFileSync(file, "utf8");
      if (!text.includes(find)) { wrong.push(`${name}, "${what}": the text to change isn't there`); continue; }
      writeFileSync(file, text.replace(find, () => put));
      const why = use(await run(dir, name), expect);
      if (why) wrong.push(`${name}, "${what}": ${why}`);
    }
  }));
  assert.deepEqual(wrong, []);
}
test("a change that breaks a component is found, and blamed on the change", () => each(breaks, function broke(r, expect) {
  const hit = bad(r).find(x => x.id === expect);
  return !hit ? `expected ${expect}, got ${ids(r).join(", ") || "nothing"}` : hit.whose !== "changed" ? `blamed on ${hit.whose}` : null;
}));
test("a change made on purpose isn't called a break", () => each(onPurpose, function meant(r) {
  const known = ids(asItCame), fresh = bad(r).filter(x => x.kind !== "choice" && !known.includes(x.id));
  return fresh.length ? `reported ${fresh.map(x => x.id).join(", ")}` : null;
}));

test("looks don't change what a component does, and code does", () => {
  const a = `import { X } from "lucide-react"\nfunction A({ className, ...props }) { return <P.Root data-slot="a" className={cn("p-2", className)} {...props}><X /></P.Root> }`;
  const same = [`import { Cross } from "@tabler/icons-react"\nconst A = ({ className, ...props }) => <P.Root className={cn("p-8 rounded", className)} {...props}><Cross size={3} /></P.Root>`, a.replace(/"p-2"/, `"p-4", big && "text-lg"`)];
  const other = [a.replace("{...props}>", "{...props} disabled>"), a.replace("<X />", "<X /><input />"), a.replace("P.Root ", "P.Item ")];
  const h = c => shapes(c).parts.A;
  for (const s of same) assert.equal(h(s), h(a), s);
  for (const s of other) assert.notEqual(h(s), h(a), s);
});
