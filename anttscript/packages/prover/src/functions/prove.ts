// Turns each promise about a function into questions for Z3, and reports only
// what it could answer. "Not proved" never means "false".
import ts from "ts-ast";
import { enclosing, functionName, imported, isAsync, lineOf, program, promiseCall } from "anttscript-checker";
import { Machine } from "./evaluate.ts";
import type { Goal, State } from "./evaluate.ts";
import { and, cant, CantProve, F, implies, less, most, not, same, truthy } from "./terms.ts";
import type { Env, Fn, Sym, Term } from "./terms.ts";
import { solver } from "./z3.ts";

export interface Proof {
  file: string; line: number; about: string; promise: string;
  status: "proved" | "not proved"; why?: string;
  /** What the proof takes as true, besides Z3 and the translation. */
  assuming: string[]; goals: number; ms: number;
}
type AnyFn = ts.FunctionDeclaration | ts.FunctionExpression | ts.ArrowFunction;
const beyond = ["calls", "canceled", "effects", "policy", "contract", "guard"];

export async function proveFile(file: string, prog: ts.Program = program([file])): Promise<Proof[]> {
  const sf = prog.getSourceFile(file);
  if (!sf) throw new Error(`can't read ${file}`);
  const checker = prog.getTypeChecker(), names = imported(sf), out: Proof[] = [];
  if (!names.size) return out;
  const broken = [...prog.getSyntacticDiagnostics(sf), ...prog.getSemanticDiagnostics(sf)][0];
  const { ask } = await solver();

  const functions = sf.statements.flatMap((s): { f: AnyFn; name: string }[] => ts.isFunctionDeclaration(s) && s.name && s.body ? [{ f: s, name: s.name.text }] : ts.isVariableStatement(s) ? s.declarationList.declarations.flatMap(d => (d.initializer && (ts.isArrowFunction(d.initializer) || ts.isFunctionExpression(d.initializer)) ? [{ f: d.initializer, name: functionName(d.initializer) }] : [])) : []);
  const own = (f: ts.Node, wanted: string): ts.CallExpression[] => { const found: ts.CallExpression[] = [], visit = (n: ts.Node): void => { const p = promiseCall(n, names); if (p?.name === wanted && ts.isCallExpression(n) && enclosing(n) === f) found.push(n); ts.forEachChild(n, visit); }; ts.forEachChild(f, visit); return found; };
  const top = (wanted: string) => sf.statements.flatMap(s => { const p = promiseCall(s, names); return p?.name === wanted ? [p.call] : []; });
  const textOf = (n: ts.Node | undefined, or_: string) => (n && ts.isStringLiteralLike(n) ? n.text : or_);
  const typeName = (t: ts.Type) => t.aliasSymbol?.name ?? t.symbol?.name ?? "";
  const keeps = new Map<string, ts.Expression[]>();
  for (const c of top("keeps")) { const k = c.typeArguments![0]!.getText(sf); keeps.set(k, [...(keeps.get(k) ?? []), c.arguments[0]!]); }

  const rulesIn = (rules: Sym): [string, Fn][] => (rules.k === "obj" ? rules.keys.map((k): [string, Fn] => { const r = rules.get(k); return r.k === "fn" ? [k, r] : cant(`its rule "${k}" isn't a function`); }) : cant("its rules aren't written out"));
  const holds = (m: Machine, r: Fn, v: Sym, st: State): Term => truthy(m.call(r, [v], st, r.node));
  const kept = (m: Machine, type: ts.Type, v: Sym, st: State): [string, Term][] => (keeps.get(typeName(type)) ?? []).flatMap(e => rulesIn(m.expr(e, st)).map(([k, r]): [string, Term] => [k, holds(m, r, v, st)]));
  /** A value that a caller could give, with what its type always keeps. */
  const given = (m: Machine, type: ts.Type, name: string, st: State): Sym => { const v = m.unknown(type, `in_${name.replace(/\W/g, "_")}`); for (const [, t] of kept(m, type, v, { env: new Map(), pc: [...st.pc] })) st.pc.push(t); return v; };

  /** One report for each promise. All of them rest on the goals from the code itself, so if one of those fails, none is proved. */
  async function settle(line: number, about: string, promise: string, work: (m: Machine, each: (promise: string, goals: () => void) => void) => Term[][] | void): Promise<void> {
    const from = performance.now(), m = new Machine(checker), rest: { promise: string; goals: Goal[]; why?: string }[] = [];
    const say = (promise: string, goals: number, why?: string) => { out.push({ file, line, about, promise, status: why === undefined ? "proved" : "not proved", ...(why === undefined ? {} : { why }), assuming: [...m.assumed].sort(), goals, ms: Math.round(performance.now() - from) }); };
    const none = (why: string) => { for (const p of new Set([...(promise ? [promise] : []), ...rest.map(r => r.promise)])) say(p, 0, why); };
    if (broken) return none(`the file has a type error: ${ts.flattenDiagnosticMessageText(broken.messageText, " ")}`);
    let ways: Term[][] = [];
    try {
      ways = work(m, (promise, goals) => {
        const before = m.goals.length;
        let one = rest.find(r => r.promise === promise);
        if (!one) rest.push((one = { promise, goals: [] }));
        try { goals(); } catch (e) { if (!(e instanceof CantProve)) throw e; one.why ??= e.message; }
        one.goals.push(...m.goals.splice(before));
      }) ?? [];
    } catch (e) { if (e instanceof CantProve) return none(e.message); throw e; }
    const known = m.preamble();
    const first = async (goals: Goal[]): Promise<string | undefined> => {
      for (const g of goals) {
        const a = await ask(`${known}\n${g.given.map(x => `(assert ${x})`).join("\n")}\n(assert ${not(g.goal)})`);
        if (a !== "unsat") return a === "sat" ? `couldn't show that ${g.what}` : `ran out of time showing that ${g.what}`;
      }
      return undefined;
    };
    // If nothing could ever meet what it requires, every promise would hold for no reason.
    if (ways.length) { let some = false; for (const w of ways) if ((await ask(`${known}\n(assert ${and(...w)})`)) !== "unsat") { some = true; break; } if (!some) return none("nothing can meet what it requires"); }
    const base = await first(m.goals);
    if (base !== undefined) return none(base);
    if (promise) say(promise, m.goals.length);
    for (const r of rest) say(r.promise, r.goals.length, r.why ?? await first(r.goals));
  }

  for (const { f, name } of functions) {
    const parts = ["requires", "ensures", "total", "throwsOnlyIf", "claim", "exact", "decreases"].filter(w => own(f, w).length > 0), skipped = beyond.filter(w => own(f, w).length > 0);
    const result = checker.getReturnTypeOfSignature(checker.getSignatureFromDeclaration(f)!), keep = keeps.has(typeName(result)) ? typeName(result) : null;
    if (!parts.length && !keep) continue;
    const says = [...own(f, "claim").map(c => textOf(c.arguments[0], "claim")), ...(parts.includes("total") ? ["always finishes"] : []), ...(parts.includes("throwsOnlyIf") ? ["throws only when it says"] : []), ...(parts.includes("exact") ? ["exact arithmetic"] : [])];
    await settle(lineOf(sf, f), name, says.join(", ") || (own(f, "ensures").length || keep ? "" : "never throws"), (m, each) => {
      for (const c of own(f, "ensures")) { const o = c.arguments[0]; if (o && ts.isObjectLiteralExpression(o)) for (const p of o.properties) if (!ts.isSpreadAssignment(p)) each(p.name!.getText(sf), () => {}); }
      if (keep) each(`keeps ${keep}`, () => {});
      if (skipped.length) cant(`it uses ${skipped[0]}(), which is checked and not proved`);
      if (isAsync(f)) cant("it waits for something");
      const st: State = { env: new Map() as Env, pc: [] };
      for (const p of f.parameters) {
        if (p.dotDotDotToken || p.initializer || p.questionToken) cant("it has optional arguments");
        const type = checker.getTypeAtLocation(p), v = given(m, type, p.name.getText(sf), st);
        m.bind(p.name, v, st.env, st);
        // An exact function has to say for itself that its numbers are whole.
        if (parts.includes("exact") && v.k === "num" && type.flags & ts.TypeFlags.Number) { const w = `${v.t}_whole`; m.declare(w, [], "Bool"); m.wholes.set(v.t, w); }
      }
      const rules: [string, Fn][] = [], self: Fn = { k: "fn", node: f, env: st.env, name };
      m.onEnsures = (r) => { rules.push(...rulesIn(r)); };
      const ends = f.body && ts.isBlock(f.body) ? m.block(f.body.statements, st, self) : [{ kind: "return" as const, st, v: m.expr(f.body as ts.Expression, st) }];
      m.onEnsures = null; m.exact = false;
      for (const e of ends) {
        if (e.kind === "throw") { m.must("it doesn't throw", m.mayThrow, e.st); continue; }
        if (e.kind !== "return" && !m.mayEnd(f)) { m.must("it always returns something", F, e.st); continue; }
        const v: Sym = e.kind === "return" ? e.v : { k: "undef" };
        for (const [k, r] of rules) each(k, () => m.must(`"${k}" holds`, holds(m, r, v, e.st), e.st));
        if (keep) each(`keeps ${keep}`, () => { for (const [k, t] of kept(m, result, v, e.st)) m.must(`the result keeps "${k}"`, t, e.st); });
        for (const w of m.wholes.values()) m.must("it requires its numbers to be whole", w, e.st);
      }
      return ends.map(e => e.st.pc);
    });
  }

  // A type's rules hold for the starting value, and each step keeps them, so they hold after any number of steps.
  for (const { f, name } of functions) {
    if (f.parameters.length !== 2) continue;
    const type = checker.getTypeAtLocation(f.parameters[0]!), k = typeName(type), result = checker.getReturnTypeOfSignature(checker.getSignatureFromDeclaration(f)!);
    const start = sf.statements.flatMap(s => (ts.isVariableStatement(s) ? [...s.declarationList.declarations] : [])).find(d => ts.isIdentifier(d.name) && /^(initial|start)/i.test(d.name.text) && typeName(checker.getTypeAtLocation(d.name)) === k);
    if (!keeps.has(k) || typeName(result) !== k || !start?.initializer) continue;
    const step = out.find(p => p.about === name && p.promise === `keeps ${k}`)!;
    await settle(lineOf(sf, f), name, `keeps ${k} after every run of events, however long`, m => {
      if (step.status !== "proved") cant(`one step isn't proved: ${step.why}`);
      const st: State = { env: new Map(), pc: [] };
      for (const [r, t] of kept(m, type, m.expr(start.initializer!, st), st)) m.must(`the starting value keeps "${r}"`, t, st);
    });
  }

  for (const c of top("law")) {
    const rule = c.arguments[1] as AnyFn;
    await settle(lineOf(sf, c), "law", textOf(c.arguments[0], "law"), m => {
      const st: State = { env: new Map(), pc: [] };
      const args = rule.parameters.map(p => given(m, checker.getTypeAtLocation(p), p.name.getText(sf), st));
      m.must("it is true", truthy(m.call({ k: "fn", node: rule, env: new Map(), name: "the law" }, args, st, c)), st);
      return [st.pc];
    });
  }
  const three = (m: Machine, c: ts.CallExpression, st: State) => { const t = checker.getTypeFromTypeNode(c.typeArguments![0]!); return ["a", "b", "c"].map(x => given(m, t, x, st)) as [Sym, Sym, Sym]; };
  for (const c of top("order")) await settle(lineOf(sf, c), "order", `${textOf(c.arguments[0], "it")} is a real order`, m => {
    const st: State = { env: new Map(), pc: [] }, [a, b, d] = three(m, c, st), f = m.expr(c.arguments[1]!, st);
    const by = (x: Sym, y: Sym): Term => { const v = m.call(f, [x, y], st, c); return v.k === "num" ? v.t : cant("it doesn't always give a number"); }, ab = by(a, b), ba = by(b, a);
    m.must("swapping two values swaps the answer", and(same(less(ab, "0"), less("0", ba)), same(less("0", ab), less(ba, "0"))), st);
    m.must("three in a row stay in order", implies(and(most(ab, "0"), most(by(b, d), "0")), most(by(a, d), "0")), st);
    return [st.pc];
  });
  for (const c of top("equality")) await settle(lineOf(sf, c), "equality", `${textOf(c.arguments[0], "it")} is a real equality${c.arguments[2] ? ", and the same looks the same" : ""}`, m => {
    const st: State = { env: new Map(), pc: [] }, [a, b, d] = three(m, c, st), f = m.expr(c.arguments[1]!, st), eq = (x: Sym, y: Sym) => truthy(m.call(f, [x, y], st, c));
    m.must("a value is the same as itself", eq(a, a), st);
    m.must("swapping two values changes nothing", same(eq(a, b), eq(b, a)), st);
    m.must("three in a row are all the same", implies(and(eq(a, b), eq(b, d)), eq(a, d)), st);
    if (c.arguments[2]) { const shown = m.expr(c.arguments[2], st); m.must("two that are the same look the same", implies(eq(a, b), m.alike(m.call(shown, [a], st, c), m.call(shown, [b], st, c), st)), st); }
    return [st.pc];
  });

  // Who may see a field: change only that field, and someone who may not see it sees no difference.
  for (const c of top("policy")) {
    const type = checker.getTypeFromTypeNode(c.typeArguments![0]!), rules = c.arguments[0];
    if (!rules || !ts.isObjectLiteralExpression(rules)) continue;
    for (const { f, name } of functions) {
      const at = f.parameters.findIndex(p => typeName(checker.getTypeAtLocation(p)) === typeName(type)), who = f.parameters.findIndex(p => p.name.getText(sf) === "viewer");
      if (at < 0 || who < 0) continue;
      for (const p of rules.properties) await settle(lineOf(sf, f), name, `policy ${typeName(type)}.${p.name!.getText(sf)}`, m => {
        const field = p.name!.getText(sf), st: State = { env: new Map(), pc: [] }, args = f.parameters.map(q => given(m, checker.getTypeAtLocation(q), q.name.getText(sf), st));
        const row = args[at]!, prop = checker.getPropertyOfType(type, field)!, other = m.unknown(checker.getTypeOfSymbol(prop), "in_other");
        if (row.k !== "obj") return void cant("its row isn't one object");
        const twin: Sym = { ...row, get: k => (k === field ? other : row.get(k)) }, rule = (rulesIn(m.expr(rules, st)).find(([k]) => k === field) ?? cant("its rule is missing"))[1];
        const may = (r: Sym) => truthy(m.call(rule, [args[who]!, r], st, c));
        st.pc.push(not(may(row)), not(may(twin)));
        const self: Fn = { k: "fn", node: f, env: new Map(), name }, see = (r: Sym) => m.call(self, args.map((a, i) => (i === at ? r : a)), st, c);
        m.must(`${field} makes no difference to someone who may not see it`, m.alike(see(row), see(twin), st), st);
        return [st.pc];
      });
    }
  }
  return out.sort((a, b) => a.line - b.line);
}
