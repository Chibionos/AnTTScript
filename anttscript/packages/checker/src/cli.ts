import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, symlinkSync, writeFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { checkBehavior, place, program, show } from "./behavior.ts";
import type { Assumption, Outcome } from "./behavior.ts";
import { checkContracts, findContracts, hasBrowser } from "./contracts.ts";
import type { ContractResult } from "./contracts.ts";
import { checkLife, contractParts, lifeOutcomes } from "./life.ts";
import { quickCheck } from "./quick.ts";
import { plural } from "./source.ts";
import { comment, compareAll, finish, headline, html } from "./report.ts";
import type { AnttReport } from "./report.ts";
import { imported, parse, rawStyles, strip } from "./source.ts";
import type { Problem } from "./source.ts";
import { baselineName, changedSince, configName, ConfigError, projectFiles, readConfig, sinceBaseline, writeBaseline } from "./project.ts";
import { checkRules, rules } from "./rules.ts";
import { init, sayInit } from "./init.ts";

const help = `antt init [folder]               add AnTTScript to a project. Changes no component
  --dry-run                      only say what it would write
  --no-skill                     leave out the skill for coding agents
antt check [folder]              check every promise and every built-in rule
  --base <git ref>               draw each look before and after, and compare
  --out <folder>                 where the report goes (default .antt/report)
  --no-browser                   only check functions and data
  --no-rules                     only check what is promised
  --verbose                      list the promises that were kept too
antt quick [folder]              only what is fast enough for every build and save
antt rules [folder]              only the built-in rules, which need no promises
  --all                          also show what the baseline lists
  --since <git ref>              only files that changed since then
  --only <rule,rule>             only these rules
  --json                         for other tools
  --write-baseline               list today's findings, so only new ones fail
  --list                         every rule, and where it comes from
antt look <folder> <look>        draw one look to a PNG, so an AI can see it
antt strip <file> [--drop-requires]  print the file with its promises removed`;

export function sources(dir: string): string[] {
  if (statSync(dir).isFile()) return [resolve(dir)];
  return readdirSync(dir, { withFileTypes: true }).flatMap(e => {
    if (e.name === "node_modules" || e.name.startsWith(".") || e.name === "dist") return [];
    const p = resolve(dir, e.name);
    return e.isDirectory() ? sources(p) : /\.tsx?$/.test(e.name) && !/\.d\.ts$|\.contract\.tsx?$/.test(e.name) ? [p] : [];
  });
}

function repoRoot(dir: string): string {
  try { return execFileSync("git", ["rev-parse", "--show-toplevel"], { cwd: statSync(dir).isFile() ? dirname(dir) : dir, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim(); } catch { return process.cwd(); }
}

/** Runs one command. A mistake in how it was called, or in the project's own settings, is said in one line and ends with 2. */
export async function main(argv: string[], say: (s: string) => void = console.log): Promise<number> {
  try { return await run(argv, say); } catch (e) {
    if (e instanceof ConfigError || (e as NodeJS.ErrnoException).code === "ENOENT") { say((e as Error).message); return 2; }
    throw e;
  }
}
async function run(argv: string[], say: (s: string) => void): Promise<number> {
  const flags = new Map<string, string | true>(), words: string[] = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]!;
    if (!a.startsWith("--")) words.push(a);
    else if (["--base", "--out", "--since", "--only"].includes(a)) { const v = argv[++i]; if (!v) { say(`${a} needs a value`); return 2; } flags.set(a, v); }
    else if (["--no-browser", "--no-rules", "--drop-requires", "--dry-run", "--no-skill", "--all", "--json", "--write-baseline", "--list", "--verbose"].includes(a)) flags.set(a, true);
    else if (a === "--help" || a === "-h") { say(help); return 0; }
    else { say(`unknown option ${a}\n${help}`); return 2; }
  }
  const [command, target = ".", extra] = words;

  if (command === "init") {
    const s = init(resolve(target), { dryRun: flags.has("--dry-run"), skill: !flags.has("--no-skill") });
    say(sayInit(s, flags.has("--dry-run")));
    return 0;
  }
  if (command === "rules") {
    if (flags.has("--list")) { for (const r of rules) say(`${r.id}\n  ${r.says}\n  If not: ${r.bug}\n  ${r.from}`); return 0; }
    const only = flags.has("--only") ? String(flags.get("--only")).split(",") : undefined, odd = only?.find(o => !rules.some(r => r.id === o));
    if (odd) { say(`there is no rule "${odd}". Run antt rules --list`); return 2; }
    const { config, root } = readConfig(resolve(target)), r = checkRules(projectFiles(resolve(target), config, root), { off: Object.keys(config.off), ...(config.server === undefined ? {} : { server: config.server }), ...(only ? { only } : {}) });
    if (flags.has("--write-baseline")) { writeBaseline(root, r.findings); say(`${r.findings.length} findings listed in ${relative(process.cwd(), join(root, baselineName))}`); return 0; }
    const since = flags.has("--since") ? changedSince(resolve(target), String(flags.get("--since"))) : null, near = <T extends { file: string }>(l: T[]) => (since ? l.filter(f => since.has(f.file)) : l);
    const { fresh, known, fixed } = sinceBaseline(root, r), show = near(flags.has("--all") ? r.findings : fresh);
    if (flags.has("--json")) say(JSON.stringify({ version: 1, findings: show.map(f => ({ ...f, file: relative(root, f.file) })), inBaseline: known.length, setAside: r.setAside.map(f => ({ ...f, file: relative(root, f.file) })), files: r.files }, null, 2));
    else {
      for (const f of show) say(`✗ ${place(f)}  ${f.message}  [${f.rule}]`);
      for (const f of near(r.setAside)) say(`! ${place(f)}  ${f.rule} set aside: ${f.reason}`);
      say(`${show.length ? "\n" : ""}${plural(r.files, "file")} read, ${show.length} ${flags.has("--all") ? "in all" : "new"}${known.length ? `, ${known.length} in the baseline` : ""}${fixed && !only ? `. ${fixed} in the baseline ${fixed === 1 ? "is" : "are"} gone. Run antt rules --write-baseline to drop them` : ""}`);
    }
    if (!r.files && !flags.has("--json")) say("No files were read, so this isn't a pass. Git may ignore them, or antt.config.json may exclude them");
    return show.length ? 1 : r.files ? 0 : 2;
  }
  if (command === "quick") {
    const r = await quickCheck(resolve(target), { rules: !flags.has("--no-rules") }), broken = r.marks.filter(m => m.kind === "broken");
    for (const m of r.marks) say(`${m.kind === "broken" ? "✗" : "–"} ${place(m)}  ${m.message}${m.rule ? `  [${m.rule}]` : ""}`);
    say(`${r.marks.length ? "\n" : ""}${plural(r.files, "file")} and ${plural(r.promises, "promise")} in ${(r.ms / 1000).toFixed(1)} s, ${broken.length} broken${r.marks.length > broken.length ? `, ${r.marks.length - broken.length} not checked` : ""}. Components, layout and pictures wait for antt check`);
    if (!r.files) say("No files were read, so this isn't a pass. Git may ignore them, or antt.config.json may exclude them");
    return broken.length ? 1 : r.marks.length || !r.files ? 2 : 0;
  }
  if (command === "strip") { say(strip(target, readFileSync(target, "utf8"), { dropRequires: flags.has("--drop-requires") })); return 0; }
  if (command === "look") {
    if (!extra) { say(help); return 2; }
    const [name, only] = extra.includes("/") ? [extra.split("/")[0]!, extra.split("/")[1]!] : ["", extra];
    const files = findContracts(resolve(target)).filter(f => f.includes(`${name}`)), results = await checkContracts(files, { layout: false, only: { look: only } });
    const out = resolve(String(flags.get("--out") ?? ".antt/looks"));
    mkdirSync(out, { recursive: true });
    for (const r of results) for (const s of r.shots) { const p = join(out, `${s.look}-${s.theme}.png`); writeFileSync(p, s.png); say(p); }
    return results.some(r => r.shots.length) ? 0 : 1;
  }
  if (command !== "check") { say(help); return command ? 2 : 0; }

  const dir = resolve(target), out = resolve(String(flags.get("--out") ?? ".antt/report"));
  const all = sources(dir), withPromises = all.filter(f => imported(parse(f, readFileSync(f, "utf8"))).size > 0);
  const prog = program(all), behavior: Outcome[] = [], problems: Problem[] = [], assumed: Assumption[] = [];
  for (const f of withPromises) { const r = await checkBehavior(f, prog); behavior.push(...r.outcomes); problems.push(...r.problems); assumed.push(...r.assumed); }
  for (const f of all) problems.push(...rawStyles(parse(f, readFileSync(f, "utf8"))));
  if (!flags.has("--no-rules")) {
    const { config, root } = readConfig(dir), r = checkRules(projectFiles(dir, config, root), { off: Object.keys(config.off), ...(config.server === undefined ? {} : { server: config.server }) }), { fresh, known } = sinceBaseline(root, r);
    problems.push(...fresh.map(f => ({ file: f.file, line: f.line, message: `${f.message} [${f.rule}]` })));
    assumed.push(...r.setAside.map(f => ({ file: f.file, line: f.line, about: f.rule, reason: f.reason })), ...Object.entries(config.off).map(([rule, reason]) => ({ file: join(root, configName), line: 1, about: `${rule}, which is off`, reason })));
    if (known.length) say(`– ${plural(known.length, "finding")} in the baseline ${known.length === 1 ? "doesn't" : "don't"} count. Run antt rules --all to see them`);
  }

  const written = statSync(dir).isDirectory() ? findContracts(dir) : [], contracts = written.filter(f => { const p = contractParts(f); return !p.has("life") || p.size > 1; }), wantsBrowser = !flags.has("--no-browser");
  for (const f of written) behavior.push(...lifeOutcomes(await checkLife(f)));
  const git = (...a: string[]) => execFileSync("git", a, { cwd: dir, encoding: "utf8" }).trim();
  let base: string | null = null, head: string | null = null;
  if (flags.has("--base") && statSync(dir).isDirectory()) { base = git("rev-parse", "--verify", "--end-of-options", `${flags.get("--base")}^{commit}`); head = git("rev-parse", "HEAD"); }
  // Deleting the last contract still takes away pictures that a person has to agree to lose.
  const gone = base ? git("ls-tree", "-r", "--name-only", base).split("\n").filter(f => /\.contract\.tsx?$/.test(f) && !written.includes(resolve(dir, f))).length : 0, drawn = contracts.length + gone;
  const browser = !drawn || (wantsBrowser && (await hasBrowser()));
  let files: AnttReport["contracts"] = [];
  if (drawn && browser) {
    rmSync(out, { recursive: true, force: true });
    mkdirSync(out, { recursive: true });
    const now = await checkContracts(contracts, { root: dir });
    let before: ContractResult[] = [], again: ContractResult[] = [];
    if (base) {
      const top = git("rev-parse", "--show-toplevel");
      // The packages may sit in a folder of a larger repo, so the old copy borrows the nearest ones.
      let packages = dir;
      while (packages !== top && !existsSync(join(packages, "node_modules"))) packages = dirname(packages);
      const copy = join(packages, ".antt", `base-${base.slice(0, 10)}`), there = join(copy, relative(top, dir)), borrowed = join(copy, relative(top, packages), "node_modules");
      if (!existsSync(copy)) git("worktree", "add", "--detach", copy, base);
      try {
        if (existsSync(join(copy, relative(top, packages))) && !existsSync(borrowed)) symlinkSync(join(packages, "node_modules"), borrowed);
        const old = existsSync(there) ? findContracts(there) : [];
        before = await checkContracts(old, { root: there, layout: false });
        again = await checkContracts(old, { root: there, layout: false });
      } finally { rmSync(borrowed, { force: true }); git("worktree", "remove", "--force", copy); }
    }
    files = compareAll(now, before, again, (name, png) => writeFileSync(join(out, name), png));
  }
  // GitHub names files from the top of the repo, so the report does too.
  const root = repoRoot(dir), rel = <T extends { file: string }>(o: T): T => ({ ...o, file: relative(root, o.file) });
  const report = finish({ base, head, browser, contracts: files.map(f => ({ ...f, file: relative(root, resolve(dir, f.file)) })), behavior: behavior.map(rel), problems: problems.map(rel), assumed: assumed.map(rel) });
  mkdirSync(out, { recursive: true });
  writeFileSync(join(out, "report.json"), JSON.stringify(report, null, 2));
  writeFileSync(join(out, "index.html"), html(report));
  writeFileSync(join(out, "comment.md"), comment(report, n => n));

  for (const p of problems) say(`✗ ${place(p)}  ${p.message}`);
  const kept = behavior.filter(o => o.status === "checked"), full = flags.has("--verbose");
  for (const o of full ? behavior : behavior.filter(o => o.status !== "checked")) {
    say(`${o.status === "checked" ? "✓" : o.status === "broken" ? "✗" : "–"} ${place(o)}  ${o.about}: ${o.promise}  ${o.status}${o.status === "not checked" ? "" : o.read ? " by reading the code" : `, ${o.cases.toLocaleString("en-US")} ${o.cases === 1 ? "case" : "cases"}${o.all ? "" : " (a sample)"}`}`);
    if (o.why) say(`    ${o.why}`);
    if (o.example) say(`    ${o.example.events ? `events ${show(o.example.events)}` : `input ${show(o.example.input)}`}\n    result ${show(o.example.result)}`);
  }
  if (!full && kept.length) {
    say(`✓ ${kept.length.toLocaleString("en-US")} ${kept.length === 1 ? "promise" : "promises"} kept. List them with --verbose`);
    // Where only some of the cases were tried, that is said even when each one passed.
    for (const why of new Set(kept.filter(o => o.why).map(o => `${place(o)}  ${o.about}: ${o.why}`))) say(`  ${why}`);
  }
  for (const a of assumed) say(`! ${place(a)}  ${a.about} takes this as true: ${a.reason}`);
  for (const c of report.contracts) {
    for (const p of c.problems) say(`✗ ${c.file}  ${p}`);
    for (const l of c.layout) say(`${l.ok ? "✓" : "✗"} ${c.file}:${l.line}  ${l.promise} ${l.say}`);
    for (const s of c.styles) say(`${s.ok ? "✓" : "✗"} ${c.file}:${s.line}  ${s.part} tokens ${s.say}`);
    for (const l of c.looks.filter(l => l.status !== "same" && base)) say(`? ${c.file}:${l.line}  ${l.look} (${l.theme}) is ${l.status}${l.changedPixels ? `, ${l.changedPixels.toLocaleString("en-US")} pixels` : ""}`);
  }
  if (drawn && !browser) say(`– ${drawn} ${drawn === 1 ? "contract" : "contracts"} not checked: ${wantsBrowser ? "Chromium isn't installed. Run: npx playwright install chromium" : "--no-browser was set"}`);
  say(`\n${headline(report)}\n${relative(process.cwd(), join(out, "index.html"))}`);
  // 0: all kept. 1: something broke. 2: something wasn't checked. 3: waiting for a person.
  return report.broken ? 1 : (!browser && wantsBrowser) || behavior.some(o => o.status === "not checked") ? 2 : report.needsApproval ? 3 : 0;
}
