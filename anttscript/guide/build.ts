// Runs every example, then writes GUIDE.md and the table in README.md.
//   node guide/build.ts           write them
//   node guide/build.ts --check   fail if they'd change, or if an example doesn't do what it says
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { checkBehavior, parse, program, rawStyles, show } from "../packages/checker/src/index.ts";
import type { BehaviorReport } from "../packages/checker/src/index.ts";
import { proveFile, solver } from "../packages/prover/src/index.ts";
import type { Proof } from "../packages/prover/src/index.ts";
import { groups } from "./constructs.ts";
import type { Construct } from "./constructs.ts";

const root = resolve(dirname(fileURLToPath(import.meta.url)), ".."), docs = join(root, "../rattle/docs");
export const wrong: string[] = [];
const file = (c: Construct, side: "src" | "broken" | "unfinished"): string | null => {
  if (!c.example) return null;
  const [app, name] = c.example.split("/") as [string, string];
  return [".ts", ".tsx"].map(x => join(root, "examples", app, side, name + x)).find(existsSync) ?? null;
};
const all = groups.flatMap(g => g.items), paths = [...new Set(all.flatMap(c => [file(c, "src"), file(c, "broken"), file(c, "unfinished")]).filter(f => f !== null))];
const prog = program(paths), results = new Map<string, BehaviorReport>(), proofs = new Map<string, Proof[]>();
for (const p of paths) {
  const r = await checkBehavior(p, prog);
  if (!p.includes("/unfinished/")) proofs.set(p, await proveFile(p, prog));
  results.set(p, { ...r, problems: [...r.problems, ...rawStyles(parse(p, readFileSync(p, "utf8")))] });
}
const anchor = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}\s_-]/gu, "").trim().replace(/\s/g, "-");
(await solver()).stop();
const count = (n: number) => n.toLocaleString("en-US");

/** Says "proved" only when the prover showed every promise in the example, for every input. */
const provedIn = (good: string): { word: string; assuming: string[] } => {
  const all = proofs.get(good) ?? [], yes = all.filter(p => p.status === "proved");
  return { word: !yes.length ? "" : yes.length === all.length ? "Proved for every input. " : `${yes.length} of ${all.length} promises proved for every input. `, assuming: [...new Set(yes.flatMap(p => p.assuming))].sort() };
};
interface Row { c: Construct; status: string; found: string; good: string | null; bad: string | null }
const rows = new Map(all.map((c): [Construct, Row] => {
  const good = file(c, "src") ?? file(c, "unfinished"), bad = file(c, "broken"), fail = (why: string) => wrong.push(`${c.name}: ${why}`);
  if (existsSync(docs)) {
    const text = readFileSync(join(docs, c.at.split("#")[0]!), "utf8"), flat = (t: string) => t.replace(/\s+/g, " "), to = c.at.split("#")[1];
    if (!flat(text).includes(flat(c.rattle ?? c.quote ?? "\0"))) fail("the words it quotes from Rattle aren't there");
    if (to && ![...text.matchAll(/^#+ (.*)$/gm)].some(m => anchor(m[1]!) === to)) fail(`${c.at} has no such heading`);
  }
  if (c.how === "none" || !c.example) {
    if (c.how === "run" || c.how === "read" || c.how === "types") fail("it has no example");
    return [c, { c, status: c.how === "none" ? "Not available" : "Part of the tools", found: "", good: null, bad: null }];
  }
  if (!good) { fail("its example is missing"); return [c, { c, status: "", found: "", good, bad }]; }
  if (!c.ours || !readFileSync(good, "utf8").includes(c.ours)) fail("the code it shows isn't in its example");
  const g = results.get(good)!, b = bad ? results.get(bad)! : null;
  if (c.how === "tool") { if (!g.outcomes.some(o => o.status === "not checked")) fail("nothing is reported as unfinished"); return [c, { c, status: "Part of the tools", found: g.outcomes.find(o => o.status === "not checked")?.why ?? "", good, bad }]; }
  if (g.problems.length || g.outcomes.some(o => o.status !== "checked")) fail(`its good example isn't clean: ${show([...g.problems, ...g.outcomes.filter(o => o.status !== "checked")])}`);
  if (!b) { fail("it has no broken twin"); return [c, { c, status: "", found: "", good, bad }]; }
  const o = b.outcomes.filter(o => o.status === "broken").sort((x, y) => Number(y.read === true && c.how === "read") - Number(x.read === true && c.how === "read"))[0], p = b.problems[0];
  if (!o && !p) fail("its broken twin passes");
  const case_ = o?.example ? ` ${o.example.events ? `Events: ${show(o.example.events)}` : `Given: ${show(o.example.input)}`}` : "";
  const n = g.outcomes.reduce((n, o) => n + o.cases, 0), sampled = g.outcomes.some(o => !o.read && !o.all);
  const status = c.how === "types" ? "Checked by TypeScript" : c.how === "read" ? "Checked by reading the code" : `${provedIn(good).word}Checked on ${count(n)} ${n === 1 ? "case" : "cases"}${sampled ? ", a sample" : ""}`;
  // The two tools have to agree: a promise that the checker breaks can't be one that the prover proved.
  for (const p of (bad && proofs.get(bad)) || []) if (p.status === "proved" && b.outcomes.some(o => o.status === "broken" && o.about === p.about && o.why?.includes(`"${p.promise}"`))) fail(`${p.promise} is proved in its broken twin`);
  return [c, { c, status, found: p && (c.how !== "run" || !o) ? p.message.split(/\.\s{2,}/)[0]! : `${o?.why ?? ""}.${case_}`, good, bad }];
}));

const rel = (p: string) => p.slice(root.length + 1), link = (c: Construct) => `../rattle/docs/${c.at}`;
const cell = (s: string) => s.replace(/\|/g, "\\|");
const proved = [...rows.values()].filter(r => r.good && r.c.how === "run" && provedIn(r.good).word.startsWith("Proved")).length;
const kinds = [...rows.values()].reduce((m, r) => { const k = r.c.how === "none" ? "none" : r.c.how === "tool" ? "tool" : "checked"; m[k]++; return m; }, { checked: 0, tool: 0, none: 0 });

export const table = [
  `${all.length} constructs: ${kinds.checked} are checked with a runnable example, and for ${proved} of these the example is also proved for every input. Another ${kinds.tool} are part of the tools, and ${kinds.none} aren't available. [The guide](GUIDE.md) has the code for each.`,
  ...groups.map(g => [``, `### ${g.title}`, ``, `| Rattle | Here | A bug it catches | Status |`, `| --- | --- | --- | --- |`,
    ...g.items.map(c => { const r = rows.get(c)!; return `| [${cell(c.name)}](GUIDE.md#${anchor(c.name)}) | ${r.good ? `[\`${c.example!.split("/")[1]}\`](${rel(r.good)})` : ""} | ${cell(c.bug ?? "")} | ${r.status} |`; })].join("\n")),
].join("\n");
export const guide = [
  `<!-- Written by guide/build.ts after it ran every example. Edit guide/constructs.ts instead. -->`,
  `# Every Rattle construct on a frontend`, ``,
  `This goes through [Rattle's guide](../rattle/docs/GUIDE.md) and [reference](../rattle/docs/REFERENCE.md), and shows what each construct becomes in TypeScript for a web page.`, ``,
  `**Checked** means tried on small cases, or read along every path. It isn't a proof.`, ``,
  `**Proved** means that a solver, Z3, showed it for every input of the type. That rests on Z3, on this project's own translation of TypeScript, on the types being right, and on what each proof says it takes as true. Rattle's proofs are checked by a small kernel and reach down to machine code. These don't.`, ``,
  `Where a construct doesn't carry over, this says why.`, ``,
  `Each example has a twin in \`broken/\` with the bug in it. What the checker said about that twin is copied below by the script that wrote this page.`, ``,
  "```sh\nnpx antt check examples/constructs/src      # all kept\nnpx antt check examples/constructs/broken   # each bug, with the case that shows it\nnpx antt-prove examples/constructs/src      # what holds for every input\n```",
  ...groups.flatMap(g => [``, `## ${g.title}`, ...g.items.flatMap(c => {
    const r = rows.get(c)!, out = [``, `### ${c.name}`, ``, `Rattle ([docs](${link(c)})):`, "", ...(c.rattle ? ["```rattle", c.rattle, "```"] : [`> ${c.quote!.replace(" | ", ": ").replaceAll("](", "](../rattle/docs/")}`])];
    if (r.good) out.push("", `Here, in [\`${rel(r.good)}\`](${rel(r.good)}):`, "", "```ts", c.ours!, "```");
    if (c.bug) out.push("", `**The bug:** ${c.bug}`);
    if (r.found && r.bad && c.bug) out.push("", `**What the checker says** about [the broken one](${rel(r.bad)}):`, "", "```text", r.found, "```");
    else if (r.found && c.how === "tool") out.push("", "The checker says:", "", "```text", r.found, "```");
    const take = c.how === "run" && r.good ? provedIn(r.good).assuming : [];
    out.push("", `**${r.status}.**${take.length ? ` The proof takes as true that ${take.join(", that ")}.` : ""}${c.note ? ` ${c.note}` : ""}`);
    return out;
  })]), ``,
].join("\n");

const readme = join(root, "README.md"), marks = /(<!-- constructs -->\n)[\s\S]*?(\n<!-- \/constructs -->)/;
export const nextReadme = readFileSync(readme, "utf8").replace(marks, (_m, a: string, b: string) => a + table + b);
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  if (!marks.test(readFileSync(readme, "utf8"))) wrong.push("README.md has no place for the table");
  for (const w of wrong) console.error(`✗ ${w}`);
  if (process.argv.includes("--check")) {
    if (nextReadme !== readFileSync(readme, "utf8") || guide !== readFileSync(join(root, "GUIDE.md"), "utf8")) { console.error("✗ the guide is out of date. Run: npm run guide"); process.exitCode = 1; }
  } else { writeFileSync(join(root, "GUIDE.md"), guide); writeFileSync(readme, nextReadme); }
  if (wrong.length) process.exitCode = 1; else console.log(`${all.length} constructs, ${kinds.checked} with a checked example`);
}
