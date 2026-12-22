// Runs every small copy, before and after its fix, then writes README.md.
//   node examples/fresh-bugs/build.ts [--check]
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";
import { fileURLToPath } from "node:url";
import { checkBehavior, checkLife, program, show } from "../../packages/checker/src/index.ts";
import { bugs, repos } from "./bugs.ts";
import type { Kind } from "./bugs.ts";

const here = import.meta.dirname, names = bugs.flatMap(b => b.example ?? b.later ?? []), later = bugs.filter(b => b.later), isPart = (n: string) => /^[A-Z]/.test(n);
const at = (side: "before" | "after", n: string) => join(here, side, isPart(n) ? `${n}.contract.ts` : `${n}.ts`);
export const wrong: string[] = [];
if (bugs.length !== 40 || new Set(bugs.map(b => b.commit)).size !== 40) wrong.push("there have to be 40 different fixes");
for (const b of bugs) if ((b.kind === "caught") !== (b.example !== undefined)) wrong.push(`${b.commit}: a caught bug needs a copy, and only a caught one has it`);
for (const side of ["before", "after"] as const) for (const f of readdirSync(join(here, side))) if (!names.includes(basename(f).split(".")[0]!)) wrong.push(`${side}/${f} isn't in the table`);

const plain = names.filter(n => !isPart(n)), prog = program(plain.flatMap(n => [at("before", n), at("after", n)])), found = new Map<string, string>();
for (const n of names) {
  const run = async (side: "before" | "after") => {
    if (isPart(n)) return { problems: [], outcomes: (await checkLife(at(side, n))).map(r => ({ status: r.status, say: `${r.promise}. After ${r.acts?.join(", ") || "it is first drawn"}: ${r.why}` })) };
    const r = await checkBehavior(at(side, n), prog);
    return { problems: r.problems, outcomes: r.outcomes.map(o => ({ status: o.status, say: `${o.why}.${o.example ? ` Given: ${show(o.example.input)}` : ""}` })) };
  };
  const before = await run("before"), after = await run("after"), o = before.outcomes.filter(o => o.status === "broken").at(-1);
  if (before.problems.length) wrong.push(`${n}: TypeScript or a style rule refuses the bug, so the promise isn't what finds it`);
  if (!o) wrong.push(`${n}: no promise breaks before the fix`);
  if (after.problems.length || !after.outcomes.length || after.outcomes.some(o => o.status !== "checked")) wrong.push(`${n}: not clean after the fix`);
  if (o) found.set(n, o.say.replace(/https?:\S+/g, ""));
}
const of = (k: Kind) => bugs.filter(b => b.kind === k).length, cell = (s: string) => s.replace(/\|/g, "\\|"), file = (n: string) => (isPart(n) ? `${n}.tsx` : `${n}.ts`);
const label: Record<Kind, string> = { caught: "**Caught**", values: "No", rule: "Not counted", facts: "No", browser: "No", parts: "No", types: "No", words: "No" };
export const page = [
  "<!-- Written by examples/fresh-bugs/build.ts after it ran every copy. Edit bugs.ts instead. -->",
  "# Forty bugs from projects it hadn't seen", "",
  `The checker was finished first, and these were picked and read afterwards, by [the rule that was written down before that](../../EVIDENCE.md). A promise about what the code is for finds ${of("caught")} of the 40 in a small copy, and passes once it's fixed.`, "",
  "We still read each fix before writing its promise. So this shows what a promise can find, not what someone would have written in time.", "",
  "| | Fixes |", "| --- | --- |",
  `| Caught by a promise about what the code is for | ${of("caught")} |`,
  `| Such a promise exists, but the checker never tried the value that shows the bug | ${of("values")} |`,
  `| You'd likely write that promise only after meeting the bug, or after deciding the behavior | ${of("rule")} |`,
  `| Only a real browser shows it | ${of("browser")} |`, `| A fact about the world or another product | ${of("facts")} |`, `| Spread over several components | ${of("parts")} |`,
  `| TypeScript's own job | ${of("types")} |`, `| Words, comments or a new warning | ${of("words")} |`, "",
  "## The caught ones", "", "| The bug | The promise | What the checker says about the copy |", "| --- | --- | --- |",
  ...bugs.filter(b => b.example).map(b => `| ${cell(b.what)} ([before](before/${file(b.example!)}), [after](after/${file(b.example!)})) | ${cell(b.why)} | ${cell(found.get(b.example!) ?? "")} |`), "",
  "## Found since", "", `The checker now also tries text with \`$&\` in it, an emoji, and tenths. With those it finds ${later.length} more. We added them after seeing these bugs, so they don't count above.`, "",
  ...later.map(b => `- ${b.what} ([before](before/${file(b.later!)}), [after](after/${file(b.later!)})): ${found.get(b.later!) ?? ""}`), "",
  "## All 40", "", "| Project | Fix | The bug | Caught? | Why |", "| --- | --- | --- | --- | --- |",
  ...bugs.map(b => `| ${b.repo} | [${b.commit}](${repos[b.repo]}/commit/${b.commit}), ${b.date} | ${cell(b.what)} | ${label[b.kind]} | ${cell(b.why)} |`), "",
  "None of these projects had a part in this, and none of their code is copied here.", "",
].join("\n");
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const to = join(here, "README.md");
  if (!process.argv.includes("--check")) writeFileSync(to, page); else if (!existsSync(to) || readFileSync(to, "utf8") !== page) wrong.push("README.md is out of date. Run: npm run bugs");
  for (const w of wrong) console.error(`✗ ${w}`);
  if (wrong.length) process.exitCode = 1; else console.log(`${of("caught")} of ${bugs.length} caught`);
}
