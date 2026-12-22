// Runs every small copy, before and after its fix, then writes README.md.
//   npm run bugs                                  write it
//   node examples/real-bugs/build.ts --check      fail if it would change, or if a copy doesn't do what the table says
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { checkBehavior, program, show } from "../../packages/checker/src/index.ts";
import { bugs, repos } from "./bugs.ts";
import type { Kind } from "./bugs.ts";

const here = import.meta.dirname, names = bugs.flatMap(b => (b.example ? [b.example] : []));
const at = (side: "before" | "after", name: string) => join(here, side, `${name}.ts`);
export const wrong: string[] = [];
if (bugs.length !== 40 || new Set(bugs.map(b => b.commit)).size !== 40) wrong.push("there have to be 40 different fixes");
for (const b of bugs) if ((b.kind === "caught") !== (b.example !== undefined)) wrong.push(`${b.commit}: a caught bug needs a copy, and only a caught one has it`);
for (const side of ["before", "after"] as const) for (const f of readdirSync(join(here, side))) if (!names.includes(f.replace(/\.ts$/, ""))) wrong.push(`${side}/${f} isn't in the table`);

const prog = program(names.flatMap(n => [at("before", n), at("after", n)]).filter(existsSync)), found = new Map<string, string>();
for (const n of names) {
  if (!existsSync(at("before", n)) || !existsSync(at("after", n))) { wrong.push(`${n} needs a before and an after`); continue; }
  const before = await checkBehavior(at("before", n), prog), after = await checkBehavior(at("after", n), prog), o = before.outcomes.find(o => o.status === "broken");
  // TypeScript has to accept the bug, or this would only show what types already do.
  if (before.problems.length) wrong.push(`${n}: TypeScript or a style rule refuses the bug, so the promise isn't what finds it`);
  if (!o) wrong.push(`${n}: no promise breaks before the fix`);
  if (after.problems.length || !after.outcomes.length || after.outcomes.some(o => o.status !== "checked")) wrong.push(`${n}: not clean after the fix`);
  if (o) found.set(n, `${o.why}.${o.example ? ` Given: ${show(o.example.input)}` : ""}`);
}

const of = (k: Kind) => bugs.filter(b => b.kind === k).length, cell = (s: string) => s.replace(/\|/g, "\\|");
const label: Record<Kind, string> = { caught: "**Caught**", rule: "Not counted", browser: "No", parts: "No", types: "No", words: "No" };
const strict = bugs.length - of("types") - of("words");
export const page = [
  "<!-- Written by examples/real-bugs/build.ts after it ran every copy. Edit bugs.ts instead. -->",
  "# Would it have caught real bugs?", "",
  `We took 40 bug fixes from four open source projects. For ${of("caught")} of them, a promise about what the code is for finds the bug in a small copy, and passes once it's fixed. We had said that at least 10 would make this worth going on with.`, "",
  "## What this doesn't show", "",
  `- **We knew the answers.** We read each fix before writing its promise. So this shows that a promise can find the bug, not that someone would have written it in time.`,
  `- **These are small copies.** We wrote each one ourselves, to hold the same mistake in a few lines. The checker hasn't been run on these projects' own code, and most of it would need splitting into plain functions first.`,
  `- **Nothing here is proved.** The checker tried small cases.`, "",
  "## How the 40 were picked", "",
  "We fixed the rule before looking at any bug. In each project, we took the ten newest commits on the main branch, on December 22, 2026, whose first line has \"fix\", \"fixes\" or \"fixed\" and which change a component's code or styles. Tests, stories, docs, build files and translations don't count. Merge commits are left out.", "",
  `That also brings in spelling and type fixes. Without those there are ${strict}.`, "",
  "## What came out", "",
  "| | Fixes |", "| --- | --- |",
  `| Caught by a promise about what the code is for | ${of("caught")} |`,
  `| A promise could find it, but you'd likely write that one only after meeting the bug | ${of("rule")} |`,
  `| Only a real browser shows it: drawing, focus or touch | ${of("browser")} |`,
  `| Spread over several parts, or over time | ${of("parts")} |`,
  `| TypeScript's own job | ${of("types")} |`,
  `| Spelling | ${of("words")} |`, "",
  "Every project already used TypeScript's strict mode, and had tests. In the copies, TypeScript accepts both the bug and the fix, with this repo's settings, which are stricter than that.", "",
  "```sh\nnpx antt check examples/real-bugs/before   # each bug, with the case that shows it\nnpx antt check examples/real-bugs/after    # all kept\n```", "",
  "## The caught ones", "",
  "| The bug | The promise | What the checker says about the copy |", "| --- | --- | --- |",
  ...bugs.filter(b => b.example).map(b => `| ${cell(b.what)} ([before](before/${b.example}.ts), [after](after/${b.example}.ts)) | ${cell(b.why)} | ${cell(found.get(b.example!) ?? "")} |`), "",
  "## All 40", "",
  "| Project | Fix | The bug | Caught? | Why |", "| --- | --- | --- | --- | --- |",
  ...bugs.map(b => `| ${b.repo} | [${b.commit}](${repos[b.repo]}/commit/${b.commit}), ${b.date} | ${cell(b.what)} | ${label[b.kind]} | ${cell(b.why)} |`), "",
  "The projects are Excalidraw, Mantine, React Select and Radix Primitives. None of them had a part in this, and none of their code is copied here.", "",
].join("\n");

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const to = join(here, "README.md");
  for (const w of wrong) console.error(`✗ ${w}`);
  if (!process.argv.includes("--check")) writeFileSync(to, page);
  else if (!existsSync(to) || readFileSync(to, "utf8") !== page) wrong.push("out of date"), console.error("✗ README.md is out of date. Run: npm run bugs");
  if (wrong.length) process.exitCode = 1; else console.log(`${of("caught")} of ${bugs.length} caught`);
}
