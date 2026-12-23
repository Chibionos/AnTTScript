// Says which of a team's copied components still do what shadcn's did, whatever
// they look like now. Nothing is run and nothing is installed.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { shapes } from "../lib/shape.mjs";
const known = JSON.parse(readFileSync(new URL("./copies.json", import.meta.url), "utf8"));
export function compare(dir) {
  const out = [];
  for (const [component, parts] of Object.entries(known.copies)) {
    const file = join(dir, `${component}.tsx`);
    if (!existsSync(file)) continue;
    const s = shapes(readFileSync(file, "utf8"));
    if (!s) { out.push({ component, file, unread: true }); continue; }
    const same = [], changed = [], added = [];
    for (const [name, hash] of Object.entries(s.parts)) (!parts[name] ? added : parts[name][hash] ? same : changed).push(name);
    out.push({ component, file, base: s.base, exports: s.exports, same, changed, added });
  }
  return out;
}
if (process.argv[1] === new URL(import.meta.url).pathname) for (const r of compare(process.argv[2])) console.log(`${r.changed.length || r.added.length ? "edited" : "as it came"}  ${r.component} (${r.base})${r.changed.length ? `  changed: ${r.changed.join(", ")}` : ""}${r.added.length ? `  added: ${r.added.join(", ")}` : ""}`);
