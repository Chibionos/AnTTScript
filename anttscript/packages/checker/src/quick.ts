// The checks that are fast enough for every build and every save: the built-in
// rules, and promises about functions and data. Pictures, layout, `life` and
// proofs take longer, so they stay with `antt check`.
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { Worker } from "node:worker_threads";
import { checkBehavior, program, show } from "./behavior.ts";
import { projectFiles, readConfig, sinceBaseline } from "./project.ts";
import { checkRules } from "./rules.ts";
import { quickWorker } from "./paths.ts";

/** Something to show at a line. Only "broken" stops a build. */
export interface Mark { file: string; line: number; message: string; kind: "broken" | "not checked"; rule?: string }
export interface QuickResult { marks: Mark[]; files: number; promises: number; ms: number; server: boolean }
export interface QuickOptions {
  /** Read only these, after an edit. Rules that need the whole project wait for the next full run. */
  only?: readonly string[];
  /** Leave the built-in rules out. */
  rules?: boolean;
}
export const digest = (text: string): string => createHash("sha256").update(text.replace(/\r\n/g, "\n")).digest("base64url").slice(0, 16);
const speaksOfPromises = /from\s*["']anttscript["']/;

export async function quickCheck(dir: string, options: QuickOptions = {}): Promise<QuickResult> {
  const from = performance.now(), { config, root } = readConfig(resolve(dir)), all = projectFiles(resolve(dir), config, root), files = options.only ? all.filter(f => options.only!.includes(f)) : all, marks: Mark[] = [];
  let server = false;
  if (options.rules !== false && files.length) {
    const r = checkRules(files, { off: [...Object.keys(config.off), ...(options.only ? ["css-variable-exists"] : [])], ...(config.server === undefined ? {} : { server: config.server }) });
    server = r.server;
    marks.push(...sinceBaseline(root, r).fresh.map((f): Mark => ({ file: f.file, line: f.line, message: f.message, kind: "broken", rule: f.rule })));
  }
  const promised = files.filter(f => /\.tsx?$/.test(f) && speaksOfPromises.test(readFileSync(f, "utf8")));
  let promises = 0;
  if (promised.length) {
    const prog = program(promised);
    for (const f of promised) {
      const r = await checkBehavior(f, prog);
      promises += r.outcomes.length;
      marks.push(...r.problems.map((p): Mark => ({ file: p.file, line: p.line, message: p.message, kind: "broken" })));
      for (const o of r.outcomes) if (o.status !== "checked") marks.push({ file: o.file, line: o.line, kind: o.status === "broken" ? "broken" : "not checked", message: `${o.about}: ${o.promise} is ${o.status}${o.example ? `. ${o.example.events ? `Events ${show(o.example.events)}` : `Input ${show(o.example.input)}`} gives ${show(o.example.result)}` : ""}${o.why ? `. ${o.why}` : ""}` });
    }
  }
  if (!options.only) remember(root, marks, server);
  return { marks, files: files.length, promises, ms: Math.round(performance.now() - from), server };
}

/** Leaves the last full result for editors, with what each file said then, so an old mark isn't shown on new text. */
function remember(root: string, marks: Mark[], server: boolean): void {
  const texts = new Map([...new Set(marks.map(m => m.file))].map(f => [relative(root, f), digest(readFileSync(f, "utf8"))]));
  mkdirSync(join(root, ".antt"), { recursive: true });
  writeFileSync(join(root, ".antt/quick.json"), JSON.stringify({ version: 1, server, texts: Object.fromEntries(texts), marks: marks.map(m => ({ ...m, file: relative(root, m.file) })) }));
}

/** The same in a thread of its own, so a build doesn't wait for it until the end. */
export function quickCheckAside(dir: string, options: QuickOptions = {}): Promise<QuickResult> {
  return new Promise((done, fail) => {
    const w = new Worker(quickWorker, { workerData: { dir, options } });
    w.once("message", (m: { result?: QuickResult; error?: string }) => (m.result ? done(m.result) : fail(new Error(m.error))));
    w.once("error", fail);
    w.once("exit", code => fail(new Error(`the check stopped early, with code ${code}`)));
  });
}
