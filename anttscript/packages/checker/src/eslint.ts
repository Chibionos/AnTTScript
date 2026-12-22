// Shows findings at their line while you type, in any editor that runs ESLint.
//   import antt from "anttscript-checker/eslint";
//   export default [antt.configs.recommended];
// The built-in rules read the text in the editor. Broken promises come from the
// last build or `antt quick`, and only while the file is as it was then.
import { readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { digest } from "./quick.ts";
import type { Mark } from "./quick.ts";
import { readConfig, sinceBaseline } from "./project.ts";
import { checkRules } from "./rules.ts";

interface Context { filename: string; sourceCode: { text: string; lines: string[] }; report(d: { loc: { start: { line: number; column: number }; end: { line: number; column: number } }; message: string }): void }
interface Last { version: 1; server: boolean; texts: Record<string, string>; marks: Mark[] }
const last = (root: string): Last | null => { try { const l = JSON.parse(readFileSync(join(root, ".antt/quick.json"), "utf8")); return l.version === 1 ? l : null; } catch { return null; } };

/** What to show for one file, given the text an editor holds. */
export function marksFor(file: string, text: string): Mark[] {
  const { config, root } = readConfig(file), before = last(root), name = relative(root, file);
  const server = config.server ?? before?.server;
  const r = checkRules([file], { unsaved: new Map([[file, text]]), off: [...Object.keys(config.off), "css-variable-exists"], ...(server === undefined ? {} : { server }) });
  const kept = before && before.texts[name] === digest(text) ? before.marks.filter(m => m.file === name && !m.rule).map(m => ({ ...m, file })) : [];
  return [...sinceBaseline(root, r).fresh.map((f): Mark => ({ file: f.file, line: f.line, message: f.message, kind: "broken", rule: f.rule })), ...kept];
}

const rule = {
  meta: { type: "problem", docs: { description: "Show broken AnTTScript promises and built-in rule findings" }, schema: [] },
  create: (context: Context) => ({
    "Program:exit"() {
      const { text, lines } = context.sourceCode;
      for (const m of marksFor(context.filename, text)) {
        const line = Math.min(m.line, lines.length), at = lines[line - 1] ?? "";
        context.report({ loc: { start: { line, column: at.length - at.trimStart().length }, end: { line, column: at.length } }, message: `${m.message}${m.rule ? ` [${m.rule}]` : ""}` });
      }
    },
  }),
};
const plugin = { meta: { name: "anttscript" }, rules: { check: rule }, configs: {} as { recommended: object } };
plugin.configs.recommended = { files: ["**/*.{ts,tsx,js,jsx}"], plugins: { antt: plugin }, rules: { "antt/check": "error" } };
export default plugin;
