// `antt init`: adds AnTTScript to a project that's already there. It changes no
// component and installs nothing, and running it twice changes nothing more.
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { above, baselineName, ConfigError, configName, projectFiles, readConfig, writeBaseline } from "./project.ts";
import { skillFile } from "./paths.ts";
import { plural } from "./source.ts";
import { checkRules, ruleNamed } from "./rules.ts";
import type { RulesReport } from "./rules.ts";

export interface Setup { root: string; wrote: string[]; kept: string[]; notes: string[]; report: RulesReport }
export function init(dir: string, options: { dryRun?: boolean; skill?: boolean } = {}): Setup {
  const root = above(dir, "package.json");
  if (!root) throw new ConfigError(`there is no package.json at or above ${dir}. Run this inside your project`);
  const wrote: string[] = [], kept: string[] = [], notes: string[] = [];
  const put = (name: string, make: () => string | null) => {
    const file = join(root, name), old = existsSync(file) ? readFileSync(file, "utf8") : null, next = make();
    if (next === null || next === old) { kept.push(name); return; }
    wrote.push(name);
    if (!options.dryRun) { mkdirSync(dirname(file), { recursive: true }); writeFileSync(file, next); }
  };
  const text = readFileSync(join(root, "package.json"), "utf8"), pkg = JSON.parse(text), deps = { ...pkg.dependencies, ...pkg.devDependencies, ...pkg.peerDependencies };
  const major = (name: string) => Number(/\d+/.exec(deps[name] ?? "")?.[0] ?? NaN);
  if (!deps.react) notes.push("This package.json doesn't list React. The React rules still read any component they find.");
  else if (major("react") < 18) notes.push(`This uses React ${major("react")}. The rules work, and drawing components for contracts needs React 18 or newer.`);
  if (!deps.typescript && !existsSync(join(root, "tsconfig.json"))) notes.push("This project has no TypeScript. The rules read JavaScript too. Promises need TypeScript.");

  const server = ["next", "@remix-run/react", "gatsby", "astro", "@react-router/node", "@tanstack/react-start"].find(n => deps[n]);
  put(configName, () => (existsSync(join(root, configName)) ? null : JSON.stringify({ exclude: [], off: {}, ...(server ? { server: true } : {}) }, null, 2) + "\n"));
  if (server) notes.push(`It uses ${server}, so the rule about the first render is on.`);

  const { config } = readConfig(root), report = checkRules(projectFiles(root, config, root), { ...(server ? { server: true } : config.server === undefined ? {} : { server: config.server }), off: Object.keys(config.off) });
  if (existsSync(join(root, baselineName))) kept.push(baselineName);
  else { wrote.push(baselineName); if (!options.dryRun) writeBaseline(root, report.findings); }

  put("package.json", () => {
    if (pkg.scripts?.antt) return null;
    // Keep the file's own indentation and last line.
    const indent = /^([ \t]+)"/m.exec(text)?.[1] ?? "  ";
    return JSON.stringify({ ...pkg, scripts: { ...pkg.scripts, antt: "antt check" } }, null, indent) + (text.endsWith("\n") ? "\n" : "");
  });
  put(".gitignore", () => {
    const file = join(root, ".gitignore"), old = existsSync(file) ? readFileSync(file, "utf8") : "";
    return /^\/?\.antt\/?$/m.test(old) ? null : `${old}${old && !old.endsWith("\n") ? "\n" : ""}.antt/\n`;
  });
  if (options.skill !== false) {
    const name = ".claude/skills/anttscript/SKILL.md", to = join(root, name);
    if (existsSync(to)) kept.push(name); else { wrote.push(name); if (!options.dryRun) { mkdirSync(dirname(to), { recursive: true }); copyFileSync(skillFile, to); } }
  }
  return { root, wrote, kept, notes, report };
}

export function sayInit(s: Setup, dryRun: boolean): string {
  const list = s.report.findings, by = [...Map.groupBy(list, f => f.rule)].sort((a, b) => b[1].length - a[1].length);
  return [
    ...s.wrote.map(w => `${dryRun ? "would write" : "wrote"}  ${w}`), ...s.kept.map(k => `kept   ${k}, as it was`), "",
    ...s.notes, ...(s.notes.length ? [""] : []),
    `Read ${plural(s.report.files, "file")}. ${list.length ? `${list.length} likely ${list.length === 1 ? "bug" : "bugs"}, by rule:` : "No built-in rule is broken."}`,
    ...by.slice(0, 8).flatMap(([rule, l]) => [`  ${rule} (${l.length}). ${ruleNamed(rule)!.bug}`, `    ${relative(process.cwd(), l[0]!.file)}:${l[0]!.line}  ${l[0]!.message}`]), "",
    ...(list.length ? [`They are listed in ${baselineName} and won't fail the check. A new one will. After fixing some, run \`npx antt rules --write-baseline\` to drop them.`] : []),
    "Next: run `npx antt check`. To see every finding again, run `npx antt rules --all`.",
  ].join("\n");
}
