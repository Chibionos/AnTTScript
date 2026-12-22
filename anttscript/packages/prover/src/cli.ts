import { relative, resolve } from "node:path";
import { program, sources } from "anttscript-checker";
import { proveFile } from "./functions/prove.ts";
import { solver } from "./functions/z3.ts";

/** Ends with 0 when every promise is proved, and 2 when some aren't. That doesn't mean they are false. */
export async function main(argv: string[], say: (s: string) => void = console.log): Promise<number> {
  if (argv.length !== 1 || argv[0]!.startsWith("-")) { say("antt-prove <folder or file>   prove what it can about every input"); return argv.length ? 2 : 0; }
  const files = sources(resolve(argv[0]!)), prog = program(files), assuming = new Set<string>();
  let proved = 0, left = 0;
  for (const f of files) for (const p of await proveFile(f, prog)) {
    if (p.status === "proved") { proved++; p.assuming.forEach(a => assuming.add(a)); } else left++;
    say(`${p.status === "proved" ? "✓" : "–"} ${relative(process.cwd(), f)}:${p.line}  ${p.about}: ${p.promise}  ${p.status}${p.why ? `: ${p.why}` : ""}`);
  }
  say(`\n${proved} proved for every input, ${left} not proved. "Not proved" isn't "false": run antt check for those.`);
  if (assuming.size) say(`Taken as true: ${[...assuming].sort().join("; ")}. So are Z3, this translation and TypeScript's types.`);
  (await solver()).stop();
  return left ? 2 : 0;
}
