// Runs the promises about functions and data on many small inputs, and replays
// every short run of events. These are tests of real code. They find bugs and
// don't prove there are none.
import { rmSync, writeFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { readFileSync } from "node:fs";
import * as esbuild from "esbuild";
import { neverRan, regionsOf, sayUnmet } from "./cover.ts";
import { bundleFor } from "./load.ts";
import { recorderPath, typesPath, workFolder } from "./paths.ts";
import ts from "ts-ast";
import { functionName, imported, instrument, isAsync, lineOf, lint, parse, promiseCall, topLevel } from "./source.ts";
import type { Problem } from "./source.ts";
import { invalid, nameIt, NoValues, positions, valuesFor } from "./values.ts";
import type { Options, Values } from "./values.ts";
import { casts, exactFunctions, exactText } from "./exact.ts";
import { allowed, effectsOf } from "./effects.ts";
import { moves } from "./moves.ts";

export interface Outcome {
  file: string; line: number; promise: string; about: string;
  status: "checked" | "broken" | "not checked";
  /** Found by reading every path of the code, with nothing run. */
  read?: true;
  /** How many cases ran, and whether that was all of them. */
  cases: number; all: boolean;
  /** Why it wasn't checked, or what went wrong. */
  why?: string;
  example?: { input?: unknown; result?: unknown; events?: unknown[] };
}
/** A fact that was taken as true. */
export interface Assumption { file: string; line: number; about: string; reason: string }
export interface BehaviorReport { outcomes: Outcome[]; problems: Problem[]; assumed: Assumption[] }

const CAP = 20_000, CANCEL_CAP = 2_000, DEPTH = 5, MAX_STATES = 4_000;

/** Short names for folders, such as `@/`, from each tsconfig that the files are under. */
function shortNames(files: string[]): Record<string, string[]> {
  const out: Record<string, string[]> = {}, configs = new Set([...new Set(files.map(f => dirname(f)))].map(d => ts.findConfigFile(d, ts.sys.fileExists)).filter(c => c !== undefined));
  for (const at of configs) {
    const { options } = ts.parseJsonConfigFileContent({ ...ts.readConfigFile(at, ts.sys.readFile).config, include: [], files: [] }, ts.sys, dirname(at)), base = (options["pathsBasePath"] as string | undefined) ?? options.baseUrl ?? dirname(at);
    for (const [k, v] of Object.entries(options.paths ?? {})) (out[k] ??= []).push(...v.map(p => resolve(base, p)));
  }
  return out;
}

export function program(files: string[]): ts.Program {
  return ts.createProgram(files, {
    strict: true, noEmit: true, target: ts.ScriptTarget.ESNext, module: ts.ModuleKind.ESNext, moduleResolution: ts.ModuleResolutionKind.Bundler,
    lib: ["lib.esnext.d.ts", "lib.dom.d.ts"], jsx: ts.JsxEmit.ReactJSX, allowImportingTsExtensions: true, skipLibCheck: true, types: [],
    paths: { ...shortNames(files), anttscript: [typesPath] },
  });
}

/** What Node says when it can't take a file or a package as it is, though a bundler can. */
const needsBundler = /No loader is configured|Could not resolve|Cannot find (module|package)|is not supported resolving ES modules|not defined by "exports"|Unknown file extension|does not provide an export named|Cannot use import statement|Unexpected token 'export'|import\.meta\.env|Named export .* not found/;
async function load(file: string, prog: ts.Program): Promise<Record<string, any>> {
  const dir = workFolder(file), own: esbuild.Plugin = { name: "antt", setup(b) {
    b.onResolve({ filter: /^anttscript$/ }, () => ({ path: recorderPath }));
    b.onLoad({ filter: /\.tsx?$/, namespace: "file" }, a => {
      if (a.path.startsWith(dirname(recorderPath)) || /[\\/]node_modules[\\/]/.test(a.path)) return null;
      const typed = prog.getSourceFile(a.path), text = typed ? exactText(typed, prog.getTypeChecker()) : readFileSync(a.path, "utf8");
      if (a.path !== file && /^\s*["']use server["']/.test(text)) return null;
      const extra = a.path === file ? `\nexport { recorded as __antt_recorded, RequiresBroken as __antt_RequiresBroken, EnsuresBroken as __antt_EnsuresBroken, Assumed as __antt_Assumed, ClaimBroken as __antt_ClaimBroken, TooLong as __antt_TooLong, Inexact as __antt_Inexact, run as __antt_run } from "anttscript";\nexport const __antt_names = { ${topLevel(parse(file, text)).join(", ")} };` : "";
      return { contents: instrument(a.path, text) + extra, loader: a.path.endsWith("x") ? "tsx" : "ts", resolveDir: dirname(a.path) };
    });
  } };
  try {
    const out = join(dir, "run.mjs");
    const built = await esbuild.build({ entryPoints: [file], bundle: true, format: "esm", platform: "node", target: "node22", write: false, logLevel: "silent", packages: "external", jsx: "automatic", outfile: out, plugins: [own] });
    writeFileSync(out, built.outputFiles[0]!.text);
    return await import(pathToFileURL(out).href);
  } catch (e) {
    if (!needsBundler.test(String((e as Error)?.message ?? e))) throw e;
    const made = await bundleFor(file, "server", [own]);
    try { return await made.load(); } finally { made.done(); }
  } finally { rmSync(dir, { recursive: true, force: true }); }
}

const freeze = <T>(v: T): T => {
  if (typeof v === "object" && v !== null && !Object.isFrozen(v) && !(v instanceof AbortSignal)) { Object.freeze(v); Object.values(v).forEach(freeze); }
  return v;
};
export const show = (v: unknown): string => {
  const s = JSON.stringify(v, (_k, x) => (x === undefined ? "undefined" : x instanceof AbortSignal ? "a signal" : typeof x === "function" ? (x.stands ?? "function") : x));
  return s === undefined ? String(v) : s.length > 400 ? s.slice(0, 397) + "..." : s;
};
const size = (v: unknown) => show(v).length;

type Fn = ts.FunctionDeclaration | ts.FunctionExpression | ts.ArrowFunction;

interface Call { readonly name: string; readonly args: readonly unknown[] }

export async function checkBehavior(file: string, prog: ts.Program = program([file])): Promise<BehaviorReport> {
  const sf = prog.getSourceFile(file);
  if (!sf) throw new Error(`can't read ${file}`);
  const checker = prog.getTypeChecker(), names = imported(sf), outcomes: Outcome[] = [], assumed: Assumption[] = [];
  const problems: Problem[] = [
    ...[...prog.getSyntacticDiagnostics(sf), ...prog.getSemanticDiagnostics(sf)].map(d => ({ file, line: d.start === undefined ? 1 : sf.getLineAndCharacterOfPosition(d.start).line + 1, message: ts.flattenDiagnosticMessageText(d.messageText, " ") })),
    ...lint(sf, checker), ...casts(sf, checker),
  ];
  if (![...names.values()].some(n => n !== "contract") || problems.length) return { outcomes, problems, assumed };

  const read = (about: string, line: number, promise: string, wrong: readonly { line: number; message: string }[]) => {
    const one = wrong[0];
    outcomes.push({ file, line: one?.line ?? line, promise, about, status: one ? "broken" : "checked", read: true, cases: 0, all: true, ...(one ? { why: wrong.map(w => w.message).join(". ") } : {}) });
  };
  for (const m of moves(sf, checker)) read(m.about, m.line, m.promise, m.problems);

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
  for (const { f, name } of functions) for (const c of own(f, "effects")) {
    const may = allowed(c), all = effectsOf(f, checker), unknown = all.filter(e => e.kind === "unknown");
    const wrong = all.filter(e => e.kind !== "unknown" && !may[e.when].has(e.kind)).map(e => ({ line: e.file === file ? e.line : lineOf(sf, c), message: `it uses ${e.what} ${e.when === "now" ? "while it runs" : "later"}, and doesn't say "${e.kind}"` }));
    const promise = `effects: ${[...may.now].join(", ") || "none"} now, ${[...may.later].join(", ") || "none"} later`;
    if (!wrong.length && unknown.length) outcomes.push({ file, line: lineOf(sf, c), promise, about: name, status: "not checked", read: true, cases: 0, all: false, why: `it calls ${unknown[0]!.what}` });
    else read(name, lineOf(sf, c), promise, wrong);
  }
  const visitAll = (n: ts.Node): void => {
    const p = promiseCall(n, names);
    if (p?.name === "assume" && ts.isCallExpression(n)) { const r = n.arguments[0]; assumed.push({ file, line: lineOf(sf, n), about: functionName(around(n)), reason: r && ts.isStringLiteralLike(r) ? r.text : "no reason given" }); }
    if (ts.isIdentifier(n) && names.get(n.text) === "todo" && !ts.isImportSpecifier(n.parent)) outcomes.push({ file, line: lineOf(sf, n), promise: ts.isPropertyAssignment(n.parent) ? n.parent.name.getText(sf) : "todo", about: functionName(around(n)), status: "not checked", cases: 0, all: false, why: `it isn't written yet. It gets ${wanted(n)} and says whether that is right` });
    ts.forEachChild(n, visitAll);
  };
  const around = (n: ts.Node): ts.Node => { for (let p = n.parent; p; p = p.parent) if (ts.isFunctionDeclaration(p) || (ts.isFunctionLike(p) && ts.isVariableDeclaration(p.parent))) return p; return sf; };
  const wanted = (n: ts.Node) => { for (let p = n.parent; p; p = p.parent) if (ts.isCallExpression(p) && p.typeArguments?.[0]) return `a ${p.typeArguments[0].getText(sf)}`; return "the value"; };
  visitAll(sf);

  const runs = [...names.values()].some(n => !["contract", "effects", "once", "atMostOnce", "take", "Once", "AtMostOnce", "Borrowed", "Sendable", "lend"].includes(n));
  if (!runs) return { outcomes, problems, assumed };
  const ran = (globalThis.__antt_ran = new Set<string>());
  const mod = await load(file, prog), real = mod.__antt_names as Record<string, any>, rec = mod.__antt_recorded(file) as import("anttscript/recorder").Recorded;
  const run = mod.__antt_run as typeof import("anttscript/recorder").run;
  const rules = new Map<string, Record<string, (v: any) => boolean>>();
  for (const k of rec.keeps) rules.set(k.type, { ...rules.get(k.type), ...k.rules });
  const keepsOf = (t: ts.Type) => { const n = t.aliasSymbol?.name ?? t.symbol?.name ?? ""; return rules.has(n) ? n : null; };
  const brokenRule = (type: string, v: unknown): string | null => {
    for (const [name, rule] of Object.entries(rules.get(type) ?? {})) if (rule(v) !== true) return name;
    return null;
  };
  const filter = (type: string, v: unknown) => brokenRule(type, v) === null;

  // Stand-ins for the functions a case is given. They note each call, and the
  // rules about calls are tried after every one.
  const failures = new WeakSet<object>();
  let log: Call[] = [], since = -1, waits = 0, cancelAt = -1, controller = new AbortController(), callBroke: string | null = null;
  const note = (name: string, args: unknown[]) => {
    log.push({ name, args });
    for (const r of run.always) for (const [k, rule] of Object.entries(r)) if (rule(log) !== true) callBroke ??= `after ${log.length} call${log.length === 1 ? "" : "s"} it broke "${k}"`;
    if (since >= 0) for (const r of run.afterCancel) for (const [k, rule] of Object.entries(r)) if (rule(log.slice(since)) !== true) callBroke ??= `it was canceled while waiting, and then it broke "${k}"`;
  };
  const opts: Options = {
    signal: () => (controller = new AbortController()).signal,
    stub(answer, slow) {
      const f = function (this: unknown, ...args: unknown[]) {
        note(f.name, args);
        if (!slow) return "value" in answer ? answer.value : undefined;
        const mine = waits++;
        return Promise.resolve().then(() => {
          if (mine === cancelAt) { since = log.length; controller.abort(); }
          if ("fails" in answer) { const e = new Error("the request failed"); failures.add(e); throw e; }
          return answer.value;
        });
      };
      Object.defineProperty(f, "stands", { value: "fails" in answer ? "a function that fails" : answer.value === undefined ? "a function" : `a function that gives ${show(answer.value)}` });
      return f;
    },
  };
  const reset = (subject: string) => { log = []; since = -1; waits = 0; callBroke = null; run.steps = 0; run.mayThrow = null; run.mustFinish = false; run.mayRun = false; run.always = []; run.end = []; run.afterCancel = []; run.subject = subject; };

  const values = (t: ts.Type, n: ts.Node, o: Options = opts) => valuesFor(t, checker, n, filter, 0, o);
  const join2 = (parts: Values[], keys: string[] = []): Values => ({ ...(parts.some(p => p.sampled) ? { sampled: true as const } : {}), size: parts.reduce((n, p) => Math.min(Number.MAX_SAFE_INTEGER, n * p.size), 1), at(i) {
    const out: unknown[] = [];
    for (const [k, p] of parts.entries()) { const v = p.at(i % p.size); if (v === invalid) return invalid; if (keys[k]) nameIt(v, keys[k]); out.push(v); i = Math.floor(i / p.size); }
    return out;
  } });
  const exactOnes = new Set(exactFunctions(sf));
  const argsOf = (f: Fn): Values => join2(f.parameters.map(p => {
    if (p.dotDotDotToken || p.questionToken || p.initializer) throw new NoValues(`it can't make the optional argument ${p.name.getText(sf)}`);
    return values(checker.getTypeAtLocation(p), p, exactOnes.has(f) ? { ...opts, numbers: [0, 1, 2, 3, -1, 0.5, Number.MAX_SAFE_INTEGER] } : opts);
  }), f.parameters.map(p => p.name.getText(sf)));
  /** A function or a T can be anything, so a few of them are never all of them. */
  const open = (f: Fn) => f.parameters.some(p => /=>|\bT\b/.test(checker.typeToString(checker.getTypeAtLocation(p), undefined, ts.TypeFormatFlags.InTypeAlias | ts.TypeFormatFlags.NoTruncation)) || hasFunction(checker.getTypeAtLocation(p)));
  const hasFunction = (t: ts.Type, depth = 0): boolean => depth < 4 && (t.getCallSignatures().length > 0 || !!(t.flags & ts.TypeFlags.TypeParameter) || (t.isUnion() ? t.types.some(x => hasFunction(x, depth + 1)) : !!(t.flags & ts.TypeFlags.Object) && !checker.isArrayType(t) && t.symbol?.name !== "AbortSignal" && checker.getPropertiesOfType(t).some(p => { const d = p.valueDeclaration; return !!d && !/lib\.[\w.]+\.d\.ts$/.test(d.getSourceFile().fileName) && hasFunction(checker.getTypeOfSymbolAtLocation(p, sf), depth + 1); })));

  /** A number that picks or counts items is whole, even where nobody wrote that down. */
  const counts = (f: Fn, name: string): boolean => /^(i|j|k|n|index|count|page|row|col|column|at|from|to)$/.test(name)
    || new RegExp(String.raw`\[\s*${name}\s*[\]+-]|\b${name}\s*(<=?|>=?|===)\s*[\w.?!]+\.length\b|\.(slice|splice|at|with|toSpliced|repeat)\([^)]*\b${name}\b`).test(f.getText(sf));
  /** The words that the function itself compares with. A case that only one of them starts is never met by chance. */
  const spoken = (f: Fn): string[] => {
    const out = new Set<string>(), seen = new Set<ts.Node>();
    const visit = (n: ts.Node): void => {
      if (ts.isStringLiteralLike(n) && n.text.length < 40 && !(ts.isCallExpression(n.parent) && promiseCall(n.parent, names))) out.add(n.text);
      // One step out, to a list or a table that it looks things up in.
      if (ts.isIdentifier(n)) { const d = checker.getSymbolAtLocation(n)?.valueDeclaration; if (d && ts.isVariableDeclaration(d) && d.getSourceFile() === sf && d.initializer && !ts.isFunctionLike(d.initializer) && !seen.has(d)) { seen.add(d); visit(d.initializer); if (ts.isObjectLiteralExpression(d.initializer)) for (const p of d.initializer.properties) if (p.name) out.add(ts.isStringLiteralLike(p.name) ? p.name.text : p.name.getText(sf)); } }
      ts.forEachChild(n, visit);
    };
    visit(f);
    return [...out].slice(0, 12);
  };
  /** Text and numbers that small ones don't stand for: `$&` in a replacement, a letter that takes four units, and tenths that don't add up. */
  const oddOnes = (f: Fn, v: Values): unknown[][] => {
    const flags = f.parameters.map(p => checker.getTypeAtLocation(p).flags), firsts = [...new Set([0, 1, 2, 3, 4].map(k => Math.min(v.size - 1, Math.floor((v.size * k) / 4))))].map(k => { const a = v.at(k); return Array.isArray(a) ? a : null; }).filter(a => a !== null), out: unknown[][] = [];
    for (const from of firsts) {
      for (const [k, t] of flags.entries()) if (t & ts.TypeFlags.String) for (const s of ["$&", "👍🏽 ok", ...spoken(f)]) out.push(from.map((x, i) => (i === k ? s : x)));
      const nums = flags.flatMap((t, k) => (t & ts.TypeFlags.Number && !counts(f, f.parameters[k]!.name.getText(sf)) ? [k] : [])).slice(0, 3), few = [0, 1, 0.1, 0.3, 0.7];
      for (let i = 0; i < (nums.length ? few.length ** nums.length : 0); i++) { const a = [...from]; nums.forEach((k, n) => { a[k] = few[Math.floor(i / few.length ** n) % few.length]; }); if (nums.some(k => !Number.isInteger(a[k]))) out.push(a); }
    }
    return out;
  };

  type Base = Pick<Outcome, "file" | "line" | "promise" | "about">;
  type Bad = { why: string; result?: unknown } | null | "skip";
  /** Runs `one` on each case and keeps the smallest failure. */
  async function sweep(v: Values, base: Base, one: (args: any[], again: () => any[]) => Bad | Promise<Bad>, cap = CAP, open = false, odd: unknown[][] = []): Promise<Outcome> {
    let cases = 0, best: Outcome["example"] | undefined, why = "", wrong = 0;
    for (const i of positions(v.size, cap)) {
      const args = v.at(i);
      if (args === invalid) continue;
      let bad = one(args as unknown[], () => v.at(i) as unknown[]);
      if (bad instanceof Promise) bad = await bad;
      if (bad === "skip") continue;
      cases++;
      if (bad && (!best || size(args) < size(best.input))) { best = { input: args, result: bad.result }; why = bad.why; }
      if (bad && ++wrong >= 200) break;
    }
    if (!best) for (const args of odd) {
      const bad = await one(structuredClone(args), () => structuredClone(args));
      if (bad === "skip") continue;
      cases++;
      if (bad) { best = { input: args, result: bad.result }; why = bad.why; break; }
    }
    const all = v.size <= cap && !open && !v.sampled;
    if (best) return { ...base, status: "broken", cases, all, why, example: best };
    if (!cases) return { ...base, status: "not checked", cases, all: false, why: "no small input satisfies what it requires" };
    return { ...base, status: "checked", cases, all };
  }
  const guarded = async (base: Base, tryIt: () => Outcome | Promise<Outcome>) => {
    try { outcomes.push(await tryIt()); } catch (e) {
      if (!(e instanceof NoValues)) throw e;
      outcomes.push({ ...base, status: "not checked", cases: 0, all: false, why: e.message });
    }
  };
  const ruleNames = (c: ts.CallExpression, word: string) => namesIn(c.arguments[0], word);
  const namesIn = (o: ts.Node | undefined, word = "rules") => { return o && ts.isObjectLiteralExpression(o) ? o.properties.filter(p => !(ts.isPropertyAssignment(p) && ts.isIdentifier(p.initializer) && names.get(p.initializer.text) === "todo")).map(p => (ts.isSpreadAssignment(p) ? p.expression.getText(sf) : p.name?.getText(sf) ?? "?")) : [word]; };

  for (const { f, name } of functions) {
    const ens = own(f, "ensures"), sig = checker.getSignatureFromDeclaration(f)!, declared = checker.getReturnTypeOfSignature(sig), result = isAsync(f) ? checker.getAwaitedType(declared) ?? declared : declared, kept = keepsOf(result);
    const any = (["requires", "total", "throwsOnlyIf", "decreases", "claim", "exact", "calls", "canceled"] as const).filter(w => own(f, w).length > 0);
    if (!ens.length && !any.length && !kept) continue;
    const says = (w: typeof any[number], text: string) => (any.includes(w) ? [text] : []);
    const parts = [
      ...ens.flatMap(e => ruleNames(e, "ensures")), ...(kept ? [`keeps ${kept}`] : []),
      ...says("total", "always finishes"), ...says("throwsOnlyIf", "throws only when it says"), ...says("decreases", "gets closer to the end each time"),
      ...own(f, "claim").map(c => (c.arguments[0] && ts.isStringLiteralLike(c.arguments[0]) ? c.arguments[0].text : "claim")), ...says("exact", "exact arithmetic"),
      ...own(f, "calls").flatMap(c => { const o = c.arguments[0]; return o && ts.isObjectLiteralExpression(o) ? o.properties.flatMap(p => (ts.isPropertyAssignment(p) ? namesIn(p.initializer) : [])) : []; }), ...own(f, "canceled").flatMap(c => ruleNames(c, "canceled").map(n => `${n} once canceled`)),
    ];
    const base = { file, line: lineOf(sf, f), promise: parts.join(", ") || "finishes without an error", about: name };
    const mutable = own(f, "ghost").length > 0, stops = any.includes("canceled");
    if (stops && !f.parameters.some(p => checker.getTypeAtLocation(p).symbol?.name === "AbortSignal")) { outcomes.push({ ...base, status: "not checked", cases: 0, all: false, why: "it takes no AbortSignal, so nothing can cancel it" }); continue; }

    const judge = (e: any): Bad => {
      if (e instanceof mod.__antt_Assumed) return "skip";
      if (e instanceof mod.__antt_RequiresBroken) return e.where === name ? "skip" : { why: e.message };
      if (e instanceof mod.__antt_EnsuresBroken) return { why: `it broke "${e.rule}"${e.where === name ? "" : ` in ${e.where}`}`, result: e.result };
      if (e instanceof mod.__antt_TooLong && run.mayRun) return null;
      // An argument that failed is the caller's business, unless this says it always finishes.
      if (failures.has(e) && !run.mustFinish && run.mayThrow !== false) return null;
      if (e instanceof mod.__antt_ClaimBroken || e instanceof mod.__antt_Inexact || e instanceof mod.__antt_TooLong) return { why: e.message };
      if (e instanceof TypeError && /read only|readonly property|not extensible|non-extensible|Cannot (assign|add|delete)|Unable to delete/.test(e.message)) return { why: "it changes its own input" };
      if (run.mayThrow === true && !run.mustFinish) return null;
      return { why: `it threw ${e?.name ?? "an error"}: ${e?.message ?? e}` };
    };
    const ended = () => { if (!callBroke) for (const r of run.end) for (const [k, rule] of Object.entries(r)) if (rule(log) !== true) callBroke ??= `it is done, and it broke "${k}"`; return callBroke; };
    const after = (r: unknown): Bad => {
      if (ended()) return { why: callBroke!, result: log };
      const b = kept && brokenRule(kept, r);
      return b ? { why: `the result breaks "${b}", which every ${kept} must keep`, result: r } : null;
    };
    const once = (args: any[]): Bad | Promise<Bad> => {
      reset(name);
      const input = mutable ? structuredClone(args) : null;
      if (!mutable) freeze(args);
      const back = () => { if (input) args.splice(0, args.length, ...input); };
      let r: any;
      try { r = real[name](...args); } catch (e) { const j = judge(e); back(); return j !== "skip" && ended() ? { why: callBroke!, result: log } : j; }
      if (r instanceof Promise) {
        let timer: NodeJS.Timeout | undefined;
        const late = new Promise<never>((_, no) => { timer = setTimeout(() => no(new NoValues("it was still waiting after two seconds, for something other than its arguments")), 2_000); });
        return Promise.race([r, late]).then(after, e => { if (e instanceof NoValues) throw e; return ended() ? { why: callBroke!, result: log } : judge(e); }).finally(() => { clearTimeout(timer); back(); });
      }
      const a = after(r); back(); return a;
    };
    const withCancel = async (args: any[], again: () => any[]): Promise<Bad> => {
      cancelAt = -1;
      const calm = await once(args);
      if (calm) return calm;
      // The same case again, stopped at each place where it was waiting.
      for (let k = 0, n = waits; k < n; k++) {
        cancelAt = k;
        try { const b = await once(again()); if (b && b !== "skip") return b; } finally { cancelAt = -1; }
      }
      return null;
    };
    await guarded(base, () => { const v = argsOf(f); return sweep(v, base, stops ? withCancel : once, stops ? CANCEL_CAP : CAP, open(f), open(f) ? [] : oddOnes(f, v)); });
  }

  // Promises that stand on their own
  const loose = (wanted: string) => sf.statements.map(s => ({ s, p: promiseCall(s, names) })).filter(x => x.p?.name === wanted).map(x => ({ line: lineOf(sf, x.s), call: x.p!.call, type: x.p!.call.typeArguments?.[0], name: x.p!.call.arguments[0] && ts.isStringLiteralLike(x.p!.call.arguments[0]) ? x.p!.call.arguments[0].text : wanted }));
  const safely = (one: () => Bad): Bad => { reset(""); try { return one(); } catch (e: any) { return e instanceof mod.__antt_RequiresBroken || e instanceof mod.__antt_Assumed ? "skip" : { why: `it threw ${e?.message ?? e}` }; } };
  for (const [i, l] of loose("law").entries()) {
    const rule = rec.laws[i]!.rule, arrow = l.call.arguments[1] as Fn, base = { file, line: l.line, promise: l.name, about: "law" };
    await guarded(base, () => sweep(argsOf(arrow), base, args => safely(() => (rule(...freeze(args)) === true ? null : { why: "it is false for this case" })), CAP, open(arrow), open(arrow) ? [] : oddOnes(arrow, argsOf(arrow))));
  }
  const several = (l: { type: ts.TypeNode | undefined }, n: number) => { const v = values(checker.getTypeFromTypeNode(l.type!), l.type!); return join2(Array.from({ length: n }, () => v)); };
  for (const [i, l] of loose("order").entries()) {
    const { compare } = rec.orders[i]!, base = { file, line: l.line, promise: `${l.name} is a real order`, about: "order" };
    await guarded(base, () => sweep(several(l, 3), base, ([a, b, c]) => safely(() => {
      const ab = compare(a, b), ba = compare(b, a), bc = compare(b, c), ac = compare(a, c);
      if (typeof ab !== "number" || Number.isNaN(ab)) return { why: `comparing the first two gives ${show(ab)}`, result: ab };
      if (Math.sign(ab) !== -Math.sign(ba)) return { why: "swapping the first two doesn't swap the answer", result: [ab, ba] };
      if (ab <= 0 && bc <= 0 && ac > 0) return { why: "the first comes before the second, the second before the third, and yet the first after the third", result: [ab, bc, ac] };
      return null;
    })));
  }
  for (const [i, l] of loose("equality").entries()) {
    const { same, shown } = rec.equalities[i]!, base = { file, line: l.line, promise: `${l.name} is a real equality${shown ? ", and the same looks the same" : ""}`, about: "equality" };
    await guarded(base, () => sweep(several(l, 3), base, ([a, b, c]) => safely(() => {
      if (!same(a, a)) return { why: "a value isn't the same as itself" };
      if (same(a, b) !== same(b, a)) return { why: "swapping the first two changes the answer" };
      if (same(a, b) && same(b, c) && !same(a, c)) return { why: "the first is the same as the second, the second as the third, and yet not the first as the third" };
      if (shown && same(a, b) && show(shown(a)) !== show(shown(b))) return { why: "it calls the first two the same, and they look different", result: [shown(a), shown(b)] };
      return null;
    })));
  }
  for (const [i, l] of loose("guard").entries()) {
    const { is } = rec.guards[i]!, base = { file, line: l.line, promise: `${l.name} lets in only what is valid`, about: "guard" };
    await guarded(base, () => {
      const v = values(checker.getTypeFromTypeNode(l.type!), l.type!), kinds = [null, undefined, "x", -7.5, true, [], {}];
      return sweep(v, base, good => safely(() => {
        if (!is(good)) return { why: "it refuses a valid value", result: good };
        // One field at a time goes missing or changes kind, which is what a changed API does.
        const row = good as unknown as Record<string, unknown>;
        if (typeof row === "object" && row !== null) for (const k of Object.keys(row)) {
          const { [k]: gone, ...rest } = row;
          const mine = typeof gone, sameKind = (x: unknown) => (x === null ? gone === null : Array.isArray(x) ? Array.isArray(gone) : typeof x === mine && gone !== null && !Array.isArray(gone));
          const other = [...positions(v.size, 200)].map(j => v.at(j)).filter(x => x !== invalid).map(x => (x as Record<string, unknown>)[k]);
          for (const bad of [rest, ...kinds.filter(x => !sameKind(x) && !other.some(o => Object.is(o, x) || (o !== null && x !== null && x !== undefined && typeof o === typeof x && Array.isArray(o) === Array.isArray(x)))).map(x => ({ ...row, [k]: x }))]) if (is(bad) && !(bad === rest && other.includes(undefined))) return { why: `it lets in a value whose ${k} is ${k in bad ? show(bad[k as keyof typeof bad]) : "missing"}`, result: bad };
        }
        return null;
      }));
    });
  }

  // Who may see what: mark each guarded field, then look for the mark in the output.
  for (const pol of rec.policies) for (const { f, name } of functions) {
    const at = f.parameters.findIndex(p => { const t = checker.getTypeAtLocation(p); return (t.aliasSymbol?.name ?? t.symbol?.name) === pol.type; });
    const who = f.parameters.findIndex(p => p.name.getText(sf) === "viewer");
    if (at < 0) continue;
    for (const [field, rule] of Object.entries(pol.rules)) {
      const base = { file, line: lineOf(sf, f), promise: `policy ${pol.type}.${field}`, about: name };
      if (who < 0) { outcomes.push({ ...base, status: "not checked", cases: 0, all: false, why: "it takes no argument named viewer" }); continue; }
      await guarded(base, () => sweep(argsOf(f), base, args => {
        const mark = "SECRET-7f3a", row = { ...args[at], [field]: mark }, viewer = typeof args[who] === "string" ? { id: args[who] } : args[who];
        const call = args.map((a, i) => (i === at ? row : a));
        return safely(() => (!rule(viewer, row) && (show(real[name](...freeze(call))) ?? "").includes(mark) ? { why: `it shows ${field} to someone who may not see it`, result: real[name](...call) } : null));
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
    await guarded(base, () => {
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
          reset(name);
          try { r = freeze(real[name](s, m)); cases++; } catch (e: any) {
            if (e instanceof mod.__antt_RequiresBroken || e instanceof mod.__antt_Assumed) continue;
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
  // A rule that held only because its case never came up isn't kept. It wasn't tried.
  const unmet = neverRan(regionsOf(sf), ran);
  for (const o of [...outcomes]) {
    if (o.status !== "checked" || o.read) continue;
    const mine = unmet.filter(r => (r.kind === "law" ? o.about === "law" && o.promise === r.rule : r.kind === "keeps" ? o.promise.includes(`keeps ${r.owner}`) : r.owner === o.about && o.promise.split(", ").includes(r.rule)));
    if (!mine.length) continue;
    const rules = new Map(mine.map(r => [r.kind === "keeps" ? `keeps ${r.owner}` : r.rule, r])), left = o.promise.split(", ").filter(p => !rules.has(p));
    outcomes.splice(outcomes.indexOf(o), 1, ...(left.length && o.about !== "law" && !/^keeps .* after every run/.test(o.promise) ? [{ ...o, promise: left.join(", ") }] : []), ...[...rules].map(([p, r]): Outcome => ({ ...o, promise: o.promise.startsWith(`${p} after`) ? o.promise : p, status: "not checked", all: false, why: r.kind === "keeps" ? `"${r.rule}": ${sayUnmet(r)}` : sayUnmet(r) })));
  }
  return { outcomes: outcomes.sort((a, b) => a.line - b.line), problems, assumed };
}

export const place = (o: { file: string; line: number }, root = process.cwd()): string => `${relative(root, o.file) || o.file}:${o.line}`;
