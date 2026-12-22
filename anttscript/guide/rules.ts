// Checks each built-in rule against its two examples, then writes RULES.md.
//   node guide/rules.ts            write it
//   node guide/rules.ts --check    fail if it would change, or if an example doesn't do what it should
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { checkRules, rules } from "../packages/checker/src/rules.ts";

const root = resolve(import.meta.dirname, ".."), at = (side: "src" | "broken", id: string) => [".tsx", ".css"].map(e => join(root, "examples/rules", side, id + e)).find(existsSync);
export const wrong: string[] = [];
/** Where a popular ESLint plugin has the same rule, or most of it. */
const also: Record<string, string> = {
  "button-has-type": "eslint-plugin-react, `button-has-type`", "role-has-state": "eslint-plugin-jsx-a11y, `role-has-required-aria-props`", "zero-is-shown": "eslint-plugin-react, `jsx-no-leaked-render`",
  "effect-cleans-up": "@eslint-react, `web-api/no-leaked-*`", "input-not-changed": "eslint-plugin-react-hooks 6 and newer, `immutability`", "first-render-matches": "eslint-plugin-react-hooks 6, `purity`, for the clock and random numbers",
};
const said = new Map<string, string>(), body = (f: string) => readFileSync(f, "utf8").trim();
for (const r of rules) {
  const good = at("src", r.id), bad = at("broken", r.id);
  if (!good || !bad) { wrong.push(`${r.id} needs an example and its broken twin`); continue; }
  const g = checkRules([good], { server: true }).findings, b = checkRules([bad], { server: true }).findings;
  if (g.length) wrong.push(`${r.id}: its good example breaks ${g.map(f => f.rule).join(", ")}`);
  if (b.length !== 1 || b[0]!.rule !== r.id) wrong.push(`${r.id}: its broken example gives ${b.map(f => f.rule).join(", ") || "nothing"}`);
  if (b[0]) said.set(r.id, `line ${b[0].line}: ${b[0].message}`);
}
export const page = [
  "<!-- Written by guide/rules.ts after it ran every example. Edit packages/checker/src/rules.ts instead. -->",
  "# Rules nobody has to write", "",
  `${rules.length} rules that browsers, React or the ARIA standard already set. They need no promises and no changes to your code:`, "",
  "```sh\nnpx antt rules src\n```", "",
  "They read the code and don't run it. So a finding is a likely bug, not a certain one, and no finding doesn't mean no bug. [How often they are right](EVIDENCE.md) was counted on real projects.", "",
  "Some of them are in ESLint plugins too, and the table says which. If you use that plugin already, turn the rule off here.", "",
  "To set one finding aside, write why on the line above it. The report lists every one:", "",
  "```tsx\n// antt-ignore drag-by-touch: the stylesheet sets touch-action\n```", "",
  "To turn a rule off, say why in `antt.config.json`:", "",
  "```json\n{ \"off\": { \"button-has-type\": \"ESLint checks this\" } }\n```", "",
  "| Rule | The bug when it's broken | Also in |", "| --- | --- | --- |",
  ...rules.map(r => `| [${r.id}](#${r.id}) | ${r.bug} | ${also[r.id] ?? ""} |`),
  ...rules.flatMap(r => { const good = at("src", r.id)!, bad = at("broken", r.id)!, ext = bad.split(".").at(-1)!; return ["", `## ${r.id}`, "", `${r.says} ([source](${r.from}))${r.server ? " It is on only in projects where a server draws the first page." : ""}`, "", `**The bug:** ${r.bug}`, "", "```" + ext, body(bad), "```", "", "What the checker says:", "", "```text", said.get(r.id) ?? "", "```", "", "Fixed:", "", "```" + ext, body(good), "```"]; }), "",
].join("\n");
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const to = join(root, "RULES.md");
  if (!process.argv.includes("--check")) writeFileSync(to, page); else if (!existsSync(to) || readFileSync(to, "utf8") !== page) wrong.push("RULES.md is out of date. Run: npm run guide");
  for (const w of wrong) console.error(`✗ ${w}`);
  if (wrong.length) process.exitCode = 1; else console.log(`${rules.length} rules, each with an example and a bug it finds`);
}
