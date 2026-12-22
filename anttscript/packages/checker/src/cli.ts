import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, symlinkSync, writeFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { checkBehavior, place, program, show } from "./behavior.ts";
import type { Assumption, Outcome } from "./behavior.ts";
import { checkContracts, findContracts, hasBrowser } from "./contracts.ts";
import type { ContractResult } from "./contracts.ts";
import { comment, compareAll, finish, headline, html } from "./report.ts";
import type { AnttReport } from "./report.ts";
import { imported, parse, rawStyles, strip } from "./source.ts";
import type { Problem } from "./source.ts";

const help = `antt check [folder]              check every promise in a folder
  --base <git ref>               draw each look before and after, and compare
  --out <folder>                 where the report goes (default .antt/report)
  --no-browser                   only check functions and data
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

export async function main(argv: string[], say: (s: string) => void = console.log): Promise<number> {
  const flags = new Map<string, string | true>(), words: string[] = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]!;
    if (!a.startsWith("--")) words.push(a);
    else if (a === "--base" || a === "--out") { const v = argv[++i]; if (!v) { say(`${a} needs a value`); return 2; } flags.set(a, v); }
    else if (a === "--no-browser" || a === "--drop-requires") flags.set(a, true);
    else { say(`unknown option ${a}\n${help}`); return 2; }
  }
  const [command, target = ".", extra] = words;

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

  const contracts = statSync(dir).isDirectory() ? findContracts(dir) : [], wantsBrowser = !flags.has("--no-browser");
  const git = (...a: string[]) => execFileSync("git", a, { cwd: dir, encoding: "utf8" }).trim();
  let base: string | null = null, head: string | null = null;
  if (flags.has("--base") && statSync(dir).isDirectory()) { base = git("rev-parse", "--verify", "--end-of-options", `${flags.get("--base")}^{commit}`); head = git("rev-parse", "HEAD"); }
  // Deleting the last contract still takes away pictures that a person has to agree to lose.
  const gone = base ? git("ls-tree", "-r", "--name-only", base).split("\n").filter(f => /\.contract\.tsx?$/.test(f) && !contracts.includes(resolve(dir, f))).length : 0, drawn = contracts.length + gone;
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
  for (const o of behavior) {
    say(`${o.status === "checked" ? "✓" : o.status === "broken" ? "✗" : "–"} ${place(o)}  ${o.about}: ${o.promise}  ${o.status}${o.status === "not checked" ? "" : o.read ? " by reading the code" : `, ${o.cases.toLocaleString("en-US")} ${o.cases === 1 ? "case" : "cases"}${o.all ? "" : " (a sample)"}`}`);
    if (o.why) say(`    ${o.why}`);
    if (o.example) say(`    ${o.example.events ? `events ${show(o.example.events)}` : `input ${show(o.example.input)}`}\n    result ${show(o.example.result)}`);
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
