// Runs the promises about functions and data on many small inputs, and replays
// every short run of events. These are tests of real code. They find bugs and
// don't prove there are none.
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { readFileSync } from "node:fs";
import * as esbuild from "esbuild";
import ts from "ts-ast";
import { functionName, imported, instrument, lineOf, lint, parse, promiseCall, topLevel } from "./source.ts";
import type { Problem } from "./source.ts";
import { invalid, NoValues, positions, valuesFor } from "./values.ts";
import type { Values } from "./values.ts";

export interface Outcome {
  file: string; line: number; promise: string; about: string;
  status: "checked" | "broken" | "not checked";
  /** How many cases ran, and whether that was all of them. */
  cases: number; all: boolean;
  /** Why it wasn't checked, or what went wrong. */
  why?: string;
  example?: { input?: unknown; result?: unknown; events?: unknown[] };
}
export interface BehaviorReport { outcomes: Outcome[]; problems: Problem[] }

const here = dirname(fileURLToPath(import.meta.url));
const recorderPath = resolve(here, "../../anttscript/src/recorder.ts");
const typesPath = resolve(here, "../../anttscript/src/index.ts");
const CAP = 20_000, DEPTH = 5, MAX_STATES = 4_000;

export function program(files: string[]): ts.Program {
  return ts.createProgram(files, {
    strict: true, noEmit: true, target: ts.ScriptTarget.ESNext, module: ts.ModuleKind.ESNext, moduleResolution: ts.ModuleResolutionKind.Bundler,
    lib: ["lib.esnext.d.ts", "lib.dom.d.ts"], jsx: ts.JsxEmit.ReactJSX, allowImportingTsExtensions: true, skipLibCheck: true, types: [],
    paths: { anttscript: [typesPath] },
  });
}

async function load(file: string): Promise<Record<string, any>> {
  // Next to the file, so its own imports still resolve.
  const dir = mkdtempSync(join(dirname(file), ".antt-"));
  try {
    const out = join(dir, "run.mjs");
    const built = await esbuild.build({
      entryPoints: [file], bundle: true, format: "esm", platform: "node", write: false, logLevel: "silent", packages: "external", jsx: "automatic", outfile: out,
      plugins: [{ name: "antt", setup(b) {
        b.onResolve({ filter: /^anttscript$/ }, () => ({ path: recorderPath }));
        b.onLoad({ filter: /\.tsx?$/ }, a => {
          if (a.path.startsWith(resolve(here, "../../anttscript"))) return null;
          const text = readFileSync(a.path, "utf8");
          const extra = a.path === file ? `\nexport { recorded as __antt_recorded, RequiresBroken as __antt_RequiresBroken, EnsuresBroken as __antt_EnsuresBroken } from "anttscript";\nexport const __antt_names = { ${topLevel(parse(file, text)).join(", ")} };` : "";
          return { contents: instrument(a.path, text) + extra, loader: a.path.endsWith("x") ? "tsx" : "ts", resolveDir: dirname(a.path) };
        });
      } }],
    });
    writeFileSync(out, built.outputFiles[0]!.text);
    return await import(pathToFileURL(out).href);
  } finally { rmSync(dir, { recursive: true, force: true }); }
}

const freeze = <T>(v: T): T => {
  if (typeof v === "object" && v !== null && !Object.isFrozen(v)) { Object.freeze(v); Object.values(v).forEach(freeze); }
  return v;
};
export const show = (v: unknown): string => {
  const s = JSON.stringify(v, (_k, x) => (x === undefined ? "undefined" : typeof x === "function" ? "function" : x));
  return s === undefined ? String(v) : s.length > 400 ? s.slice(0, 397) + "..." : s;
};
const size = (v: unknown) => show(v).length;

type Fn = ts.FunctionDeclaration | ts.FunctionExpression | ts.ArrowFunction;

export async function checkBehavior(file: string, prog: ts.Program = program([file])): Promise<BehaviorReport> {
  const sf = prog.getSourceFile(file);
  if (!sf) throw new Error(`can't read ${file}`);
  const checker = prog.getTypeChecker(), names = imported(sf), outcomes: Outcome[] = [];
  const problems: Problem[] = [
    ...[...prog.getSyntacticDiagnostics(sf), ...prog.getSemanticDiagnostics(sf)].map(d => ({ file, line: d.start === undefined ? 1 : sf.getLineAndCharacterOfPosition(d.start).line + 1, message: ts.flattenDiagnosticMessageText(d.messageText, " ") })),
    ...lint(sf, checker),
  ];
  if (![...names.values()].some(n => n !== "contract" && n !== "useWidth") || problems.length) return { outcomes, problems };

  const mod = await load(file), real = mod.__antt_names as Record<string, any>, rec = mod.__antt_recorded(file) as import("../../anttscript/src/recorder.ts").Recorded;
  const rules = new Map<string, Record<string, (v: any) => boolean>>();
  for (const k of rec.keeps) rules.set(k.type, { ...rules.get(k.type), ...k.rules });
  const keepsOf = (t: ts.Type) => { const n = t.aliasSymbol?.name ?? t.symbol?.name ?? ""; return rules.has(n) ? n : null; };
  const brokenRule = (type: string, v: unknown): string | null => {
    for (const [name, rule] of Object.entries(rules.get(type) ?? {})) if (rule(v) !== true) return name;
    return null;
  };
  const filter = (type: string, v: unknown) => brokenRule(type, v) === null;
  const values = (t: ts.Type, n: ts.Node) => valuesFor(t, checker, n, filter);
  const join2 = (parts: Values[]): Values => ({ size: parts.reduce((n, p) => Math.min(Number.MAX_SAFE_INTEGER, n * p.size), 1), at(i) {
    const out: unknown[] = [];
    for (const p of parts) { const v = p.at(i % p.size); if (v === invalid) return invalid; out.push(v); i = Math.floor(i / p.size); }
    return out;
  } });
  const argsOf = (f: Fn): Values => join2(f.parameters.map(p => {
    if (p.dotDotDotToken || p.questionToken || p.initializer) throw new NoValues(`it can't make the optional argument ${p.name.getText(sf)}`);
    return values(checker.getTypeAtLocation(p), p);
  }));

  /** Runs `one` on each case and keeps the smallest failure. */
  function sweep(v: Values, base: Pick<Outcome, "file" | "line" | "promise" | "about">, one: (args: any[]) => { why: string; result?: unknown } | null | "skip"): Outcome {
    let cases = 0, best: Outcome["example"] | undefined, why = "", failures = 0;
    for (const i of positions(v.size, CAP)) {
      const args = v.at(i);
      if (args === invalid) continue;
      const bad = one(args as unknown[]);
      if (bad === "skip") continue;
      cases++;
      if (bad && (!best || size(args) < size(best.input))) { best = { input: args, result: bad.result }; why = bad.why; }
      if (bad && ++failures >= 200) break;
    }
    if (best) return { ...base, status: "broken", cases, all: v.size <= CAP, why, example: best };
    if (!cases) return { ...base, status: "not checked", cases, all: false, why: "no small input satisfies what it requires" };
    return { ...base, status: "checked", cases, all: v.size <= CAP };
  }
  const guarded = (base: Pick<Outcome, "file" | "line" | "promise" | "about">, run: () => Outcome) => {
    try { outcomes.push(run()); } catch (e) {
      if (!(e instanceof NoValues)) throw e;
      outcomes.push({ ...base, status: "not checked", cases: 0, all: false, why: e.message });
    }
  };

  // Functions
  const functions: { f: Fn; name: string }[] = [];
  for (const s of sf.statements) {
    if (ts.isFunctionDeclaration(s) && s.name && s.body) functions.push({ f: s, name: s.name.text });
    if (ts.isVariableStatement(s)) for (const d of s.declarationList.declarations) if (d.initializer && (ts.isArrowFunction(d.initializer) || ts.isFunctionExpression(d.initializer))) functions.push({ f: d.initializer, name: functionName(d.initializer) });
  }
  const own = (f: Fn, wanted: string) => {
    let found: ts.CallExpression[] = [];
    const visit = (n: ts.Node): void => { if (n !== f && ts.isFunctionLike(n)) return; const p = promiseCall(n, names); if (p?.name === wanted && ts.isCallExpression(n)) found.push(n); ts.forEachChild(n, visit); };
    if (f.body) visit(f.body);
    return found;
  };
  for (const { f, name } of functions) {
    const ens = own(f, "ensures"), req = own(f, "requires"), sig = checker.getSignatureFromDeclaration(f)!, result = checker.getReturnTypeOfSignature(sig), kept = keepsOf(result);
    if (!ens.length && !req.length && !kept) continue;
    const parts = [...ens.flatMap(e => (e.arguments[0] && ts.isObjectLiteralExpression(e.arguments[0]) ? e.arguments[0].properties.map(p => p.name?.getText(sf) ?? "?") : ["ensures"])), ...(kept ? [`keeps ${kept}`] : [])];
    const base = { file, line: lineOf(sf, f), promise: parts.join(", ") || "finishes without an error", about: name };
    const mutable = own(f, "ghost").length > 0;
    guarded(base, () => sweep(argsOf(f), base, args => {
      const input = structuredClone(args);
      if (!mutable) freeze(args);
      try {
        const r = real[name](...args);
        const b = kept && brokenRule(kept, r);
        return b ? { why: `the result breaks "${b}", which every ${kept} must keep`, result: r } : null;
      } catch (e: any) {
        if (e instanceof mod.__antt_RequiresBroken) return e.where === name ? "skip" : { why: e.message };
        if (e instanceof mod.__antt_EnsuresBroken) return { why: `it broke "${e.rule}"${e.where === name ? "" : ` in ${e.where}`}`, result: e.result };
        if (e instanceof TypeError && /read only|not extensible|Cannot (assign|add|delete)/.test(e.message)) return { why: "it changes its own input" };
        return { why: `it threw ${e?.name ?? "an error"}: ${e?.message ?? e}` };
      } finally { if (mutable) args.splice(0, args.length, ...input); }
    }));
  }

  // Laws
  const laws = sf.statements.map(s => ({ s, p: promiseCall(s, names) })).filter(x => x.p?.name === "law");
  laws.forEach(({ s, p }, i) => {
    const l = rec.laws[i]!, arrow = p!.call.arguments[1] as Fn, base = { file, line: lineOf(sf, s), promise: l.name, about: "law" };
    guarded(base, () => sweep(argsOf(arrow), base, args => {
      try { return l.rule(...freeze(args)) === true ? null : { why: "it is false for this case" }; }
      catch (e: any) { return e instanceof mod.__antt_RequiresBroken ? "skip" : { why: `it threw ${e?.message ?? e}` }; }
    }));
  });

  // Who may see what: mark each guarded field, then look for the mark in the output.
  for (const pol of rec.policies) for (const { f, name } of functions) {
    const at = f.parameters.findIndex(p => { const t = checker.getTypeAtLocation(p); return (t.aliasSymbol?.name ?? t.symbol?.name) === pol.type; });
    const who = f.parameters.findIndex(p => p.name.getText(sf) === "viewer");
    if (at < 0) continue;
    for (const [field, rule] of Object.entries(pol.rules)) {
      const base = { file, line: lineOf(sf, f), promise: `policy ${pol.type}.${field}`, about: name };
      if (who < 0) { outcomes.push({ ...base, status: "not checked", cases: 0, all: false, why: "it takes no argument named viewer" }); continue; }
      guarded(base, () => sweep(argsOf(f), base, args => {
        const mark = "SECRET-7f3a", row = { ...args[at], [field]: mark }, viewer = typeof args[who] === "string" ? { id: args[who] } : args[who];
        const call = args.map((a, i) => (i === at ? row : a));
        try { return !rule(viewer, row) && (show(real[name](...freeze(call))) ?? "").includes(mark) ? { why: `it shows ${field} to someone who may not see it`, result: real[name](...call) } : null; }
        catch (e: any) { return e instanceof mod.__antt_RequiresBroken ? "skip" : { why: `it threw ${e?.message ?? e}` }; }
      }));
    }
  }

  // Every short run of events from the starting state.
  for (const { f, name } of functions) {
    if (f.parameters.length !== 2) continue;
    const state = checker.getTypeAtLocation(f.parameters[0]!), result = checker.getReturnTypeOfSignature(checker.getSignatureFromDeclaration(f)!), kept = keepsOf(state);
    if (!kept || keepsOf(result) !== kept) continue;
    const start = Object.keys(real).find(k => /^(initial|start)/i.test(k) && typeof real[k] !== "function");
    if (!start) continue;
    const base = { file, line: lineOf(sf, f), promise: `keeps ${kept} after every run of events`, about: name };
    guarded(base, () => {
      const events = values(checker.getTypeAtLocation(f.parameters[1]!), f), msgs: unknown[] = [];
      for (const i of positions(events.size, 60)) { const m = events.at(i); if (m !== invalid) msgs.push(freeze(m)); }
      const seen = new Set<string>([show(real[start])]);
      let front: { s: unknown; path: unknown[] }[] = [{ s: freeze(structuredClone(real[start])), path: [] }], cases = 0;
      const first = brokenRule(kept, real[start]);
      if (first) return { ...base, status: "broken", cases: 1, all: true, why: `the starting state breaks "${first}"`, example: { events: [], result: real[start] } };
      let all = events.size <= 60;
      for (let d = 0; d < DEPTH && front.length; d++) {
        const next: typeof front = [];
        for (const { s, path } of front) for (const m of msgs) {
          let r: unknown;
          try { r = freeze(real[name](s, m)); cases++; } catch (e: any) {
            if (e instanceof mod.__antt_RequiresBroken) continue;
            return { ...base, status: "broken", cases, all, why: e instanceof mod.__antt_EnsuresBroken ? `it broke "${e.rule}"` : `it threw ${e?.message ?? e}`, example: { events: [...path, m], result: s } };
          }
          const b = brokenRule(kept, r);
          if (b) return { ...base, status: "broken", cases, all, why: `after ${path.length + 1} event${path.length ? "s" : ""} the state breaks "${b}"`, example: { events: [...path, m], result: r } };
          const key = JSON.stringify(r);
          if (!seen.has(key)) { if (seen.size < MAX_STATES) { seen.add(key); next.push({ s: r, path: [...path, m] }); } else all = false; }
        }
        front = next;
      }
      return { ...base, status: "checked", cases, all: all && !front.length };
    });
  }
  return { outcomes, problems };
}

export const place = (o: { file: string; line: number }, root = process.cwd()): string => `${relative(root, o.file) || o.file}:${o.line}`;
