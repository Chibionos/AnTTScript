// Reads every version of every component that shadcn/ui has had, and writes what
// each did to copies.json. Run: node build-copies.mjs <a full clone of shadcn-ui/ui>
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { shapes } from "../lib/shape.mjs";
const repo = process.argv[2], git = (a, input) => execFileSync("git", ["-C", repo, ...a], { input, maxBuffer: 1 << 30 });
const wanted = JSON.parse(readFileSync(new URL("./components.json", import.meta.url), "utf8"));
const versions = new Map(); // blob -> { component, date, path }
// "R" and "C" lines carry two paths. --no-renames leaves plain ones.
const log = git(["log", "--no-renames", "--raw", "--no-abbrev", "--format=@%cs", "HEAD", "--", "*/ui/*.tsx"]).toString();
let date = "";
for (const l of log.split("\n")) {
  if (l[0] === "@") { date = l.slice(1); continue; }
  const m = /^:\d+ \d+ \w+ (\w+) [AM]\t(.*\/(?:registry|components|styles)\/(?:.*\/)?ui\/([\w-]+)\.tsx)$/.exec(l);
  if (!m || !wanted.includes(m[3])) continue;
  // The log runs from new to old, so this ends up as the first day a version was there.
  const key = `${m[3]} ${m[1]}`, old = versions.get(key);
  versions.set(key, { component: m[3], blob: m[1], since: date, until: old?.until ?? date });
}
const list = [...versions.values()], out = git(["cat-file", "--batch"], list.map(v => v.blob).join("\n") + "\n");
let at = 0; const copies = {};
for (const v of list) {
  const end = out.indexOf(10, at), size = Number(out.subarray(at, end).toString().split(" ")[2]), code = out.subarray(end + 1, end + 1 + size).toString(); at = end + 2 + size;
  const s = shapes(code); if (!s) continue;
  const c = (copies[v.component] ??= {});
  for (const [name, hash] of Object.entries(s.parts)) { const k = ((c[name] ??= {})[hash] ??= { on: s.base, since: v.since }); if (v.since < k.since) k.since = v.since; if (v.until > (k.last ?? "")) k.last = v.until; }
}
const commit = git(["rev-parse", "HEAD"]).toString().trim();
writeFileSync(new URL("./copies.json", import.meta.url), JSON.stringify({ about: "What every version of each shadcn/ui component did, as hashes. Written by build-copies.mjs.", from: `shadcn-ui/ui at ${commit}`, copies }) + "\n");
console.log(`${list.length} versions, ${Object.keys(copies).length} components, ${Object.values(copies).flatMap(c => Object.values(c)).flatMap(Object.keys).length} different parts`);
