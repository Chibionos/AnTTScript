// Values that are used exactly once, and values that are only lent. Both are
// checked by reading the code along every path, the way a compiler would.
import ts from "ts-ast";
import { functionName, imported, lineOf, promiseCall, promiseNames } from "./source.ts";
import type { Problem } from "./source.ts";

type Kind = "once" | "at most once";
/** `tried` is used inside a `try`, seen from its `catch`: using it again is wrong, and leaving it is fine. */
type Status = "live" | "used" | "maybe" | "none" | "tried";
class State { vars = new Map<ts.Symbol, Status>(); dead = false; copy(): State { const s = new State(); s.vars = new Map(this.vars); s.dead = this.dead; return s; } }

function join(a: State, b: State): State {
  if (a.dead) return b.copy();
  if (b.dead) return a.copy();
  const out = new State();
  for (const [v, x] of a.vars) {
    const y = b.vars.get(v);
    if (y === undefined) continue;
    const has = (s: Status) => x === s || y === s;
    out.vars.set(v, x === y ? x : has("maybe") ? "maybe" : has("live") ? (has("none") ? "live" : "maybe") : has("tried") ? "tried" : "used");
  }
  return out;
}

export function onceKind(t: ts.Type): Kind | null {
  const parts = (t.isUnion() ? t.types : [t]).filter(x => !(x.flags & (ts.TypeFlags.Null | ts.TypeFlags.Undefined)));
  const kinds = parts.map(x => {
    if (!x.getProperty("__value")) return null;
    const literal = ["once", "at most once"].filter(k => x.getProperties().some(p => p.name.startsWith("__@tag") && literalOf(p) === k));
    return (literal[0] ?? null) as Kind | null;
  });
  return kinds.length && kinds.every(k => k !== null) ? (kinds.includes("once") ? "once" : "at most once") : null;
}
const literalOf = (p: ts.Symbol): string | null => { const d = p.valueDeclaration; return d && ts.isPropertySignature(d) && d.type && ts.isLiteralTypeNode(d.type) && ts.isStringLiteral(d.type.literal) ? d.type.literal.text : null; };
const atOnce = new Set(["map", "filter", "forEach", "reduce", "some", "every", "find", "findIndex", "flatMap", "sort", "toSorted"]);

export interface Moves { about: string; line: number; promise: string; problems: Problem[] }

export function moves(sf: ts.SourceFile, checker: ts.TypeChecker): Moves[] {
  const names = imported(sf), out: Moves[] = [];
  if (![...names.values()].some(n => ["once", "atMostOnce", "take", "lend", "Once", "AtMostOnce", "Borrowed"].includes(n))) return out;
  const visit = (n: ts.Node): void => {
    if (ts.isFunctionLike(n) && (n as ts.FunctionDeclaration).body) {
      const r = onceIn(n as ts.FunctionLikeDeclaration, checker, names);
      if (r.found) out.push({ about: functionName(n), line: lineOf(sf, n), promise: "each once value is used exactly once, on every path", problems: r.problems });
    }
    if (ts.isCallExpression(n) && promiseCall(n, names)?.name === "lend") {
      const use = n.arguments[1], f = enclosingName(n);
      if (use && (ts.isArrowFunction(use) || ts.isFunctionExpression(use))) out.push({ about: f, line: lineOf(sf, n), promise: "what is lent is not kept", problems: loan(use, checker) });
    }
    ts.forEachChild(n, visit);
  };
  visit(sf);
  return out;
}
const enclosingName = (n: ts.Node): string => { for (let p = n.parent; p; p = p.parent) if (ts.isFunctionLike(p)) { const s = functionName(p); if (s !== "(anonymous)") return s; } return "(top level)"; };

function onceIn(f: ts.FunctionLikeDeclaration, checker: ts.TypeChecker, names: Map<string, string>): { found: boolean; problems: Problem[] } {
  const sf = f.getSourceFile(), problems: Problem[] = [], kinds = new Map<ts.Symbol, Kind>(), said = new Set<string>();
  let found = false;
  const say = (n: ts.Node, message: string) => { const k = `${n.pos} ${message}`; if (!said.has(k)) { said.add(k); problems.push({ file: sf.fileName, line: lineOf(sf, n), message }); } };
  const symbol = (n: ts.Node): ts.Symbol | undefined => (ts.isShorthandPropertyAssignment(n.parent) && n.parent.name === n ? checker.getShorthandAssignmentValueSymbol(n.parent) : checker.getSymbolAtLocation(n));
  const kindOf = (n: ts.Node) => onceKind(checker.getTypeAtLocation(n));
  type Target = { label: string | null; loop: boolean; outer: Set<ts.Symbol>; breaks: State[]; continues: State[] };
  const targets: Target[] = [];

  const declare = (name: ts.BindingName, st: State, status: Status = "live"): void => {
    if (ts.isIdentifier(name)) {
      const k = kindOf(name), s = checker.getSymbolAtLocation(name);
      if (k && s) { found = true; kinds.set(s, k); st.vars.set(s, status); }
    } else for (const e of name.elements) if (ts.isBindingElement(e)) declare(e.name, st);
  };
  const use = (n: ts.Identifier, st: State) => {
    const s = symbol(n), was = s && st.vars.get(s);
    if (!s || !was || st.dead) return;
    if (was === "used" || was === "tried") say(n, `${n.text} is used here, and it was used already`);
    if (was === "maybe") say(n, `${n.text} is used here, and on some paths it was used already`);
    if (was !== "none") st.vars.set(s, "used");
  };
  const leave = (at: ts.Node, st: State, inside?: (s: ts.Symbol) => boolean) => {
    if (st.dead) return;
    for (const [s, x] of st.vars) if ((!inside || inside(s)) && kinds.get(s) === "once" && (x === "live" || x === "maybe")) say(at, `${s.name} ${x === "live" ? "is never used" : "isn't used on every path"}, and it has to be used exactly once`);
  };
  const tracked = (n: ts.Node, st: State): ts.Symbol | null => { while (ts.isParenthesizedExpression(n)) n = n.expression; if (!ts.isIdentifier(n)) return null; const s = symbol(n); return s && st.vars.has(s) ? s : null; };
  const isNothing = (n: ts.Node) => n.kind === ts.SyntaxKind.NullKeyword || (ts.isIdentifier(n) && n.text === "undefined");

  /** Reads a condition, and what it says about a value that may be null. */
  const cond = (n: ts.Expression, st: State): [State, State] => {
    if (ts.isParenthesizedExpression(n)) return cond(n.expression, st);
    if (ts.isPrefixUnaryExpression(n) && n.operator === ts.SyntaxKind.ExclamationToken) { const [a, b] = cond(n.operand, st); return [b, a]; }
    const without = (s: ts.Symbol): [State, State] => { const yes = st.copy(), no = st.copy(); if (no.vars.get(s) === "live") no.vars.set(s, "none"); return [yes, no]; };
    const s = tracked(n, st);
    if (s) return without(s);
    if (ts.isBinaryExpression(n)) {
      const op = n.operatorToken.kind, K = ts.SyntaxKind;
      if (op === K.AmpersandAmpersandToken) { const [a, no] = cond(n.left, st), [yes, no2] = cond(n.right, a); return [yes, join(no, no2)]; }
      if (op === K.BarBarToken) { const [yes, a] = cond(n.left, st), [yes2, no] = cond(n.right, a); return [join(yes, yes2), no]; }
      const v = isNothing(n.right) ? tracked(n.left, st) : isNothing(n.left) ? tracked(n.right, st) : null;
      if (v && (op === K.EqualsEqualsEqualsToken || op === K.EqualsEqualsToken)) { const [yes, no] = without(v); return [no, yes]; }
      if (v && (op === K.ExclamationEqualsEqualsToken || op === K.ExclamationEqualsToken)) return without(v);
    }
    expr(n, st);
    return [st.copy(), st.copy()];
  };
  const set = (st: State, to: State) => { st.vars = to.vars; st.dead = to.dead; };

  const expr = (n: ts.Node, st: State): void => {
    if (ts.isTypeNode(n)) return;
    if (ts.isIdentifier(n)) return use(n, st);
    const p = promiseCall(n, names);
    if (p && (promiseNames as readonly string[]).includes(p.name)) return;
    if (ts.isFunctionLike(n)) {
      const look = (x: ts.Node): void => { if (ts.isIdentifier(x)) { const s = symbol(x); if (s && st.vars.has(s)) { say(x, `${x.text} goes into a function that could run more than once, so it could be used more than once`); st.vars.set(s, "used"); } } ts.forEachChild(x, look); };
      ts.forEachChild(n, look);
      return;
    }
    if (ts.isConditionalExpression(n)) { const [a, b] = cond(n.condition, st); expr(n.whenTrue, a); expr(n.whenFalse, b); return set(st, join(a, b)); }
    if (ts.isTypeOfExpression(n) && tracked(n.expression, st)) return;
    if (ts.isBinaryExpression(n)) {
      const op = n.operatorToken.kind, K = ts.SyntaxKind;
      if (op === K.AmpersandAmpersandToken || op === K.BarBarToken || op === K.QuestionQuestionToken) {
        const [yes, no] = cond(n.left, st), go = op === K.AmpersandAmpersandToken ? yes : no, stay = op === K.AmpersandAmpersandToken ? no : yes;
        // `a ?? b` gives a itself when it is there, so that is a use.
        const s = tracked(n.left, st);
        if (op !== K.AmpersandAmpersandToken && s && stay.vars.get(s) !== "none") use(n.left as ts.Identifier, stay);
        expr(n.right, go);
        return set(st, join(go, stay));
      }
      if (op === K.EqualsToken) {
        expr(n.right, st);
        const s = tracked(n.left, st);
        if (s) { if (["live", "maybe"].includes(st.vars.get(s)!) && kinds.get(s) === "once") say(n, `${s.name} is replaced before it was used`); st.vars.set(s, isNothing(n.right) ? "none" : "live"); }
        else if (kindOf(n.right)) { found = true; say(n.right, "a once value is stored where its uses can't be followed"); }
        else expr(n.left, st);
        return;
      }
      if ([K.EqualsEqualsEqualsToken, K.EqualsEqualsToken, K.ExclamationEqualsEqualsToken, K.ExclamationEqualsToken].includes(op)) { for (const x of [n.left, n.right]) if (!tracked(x, st)) expr(x, st); return; }
    }
    if ((ts.isPropertyAssignment(n) && kindOf(n.initializer)) || (ts.isShorthandPropertyAssignment(n) && kindOf(n.name)) || (ts.isArrayLiteralExpression(n) && n.elements.some(kindOf))) {
      found = true;
      say(n, "a once value goes into an object or a list, where its uses can't be followed");
    }
    if (ts.isShorthandPropertyAssignment(n)) return use(n.name, st);
    if (ts.isPropertyAccessExpression(n)) return expr(n.expression, st);
    if (ts.isPropertyAssignment(n)) return expr(n.initializer, st);
    if (ts.isJsxAttribute(n)) { if (n.initializer) expr(n.initializer, st); return; }
    ts.forEachChild(n, k => expr(k, st));
  };

  const block = (list: readonly ts.Statement[], st: State, end: ts.Node) => {
    const before = new Set(st.vars.keys());
    for (const s of list) { if (st.dead) break; stmt(s, st); }
    if (!st.dead) { leave(end, st, s => !before.has(s)); for (const s of [...st.vars.keys()]) if (!before.has(s)) st.vars.delete(s); }
  };
  const loop = (n: ts.IterationStatement, st: State, turn: (s: State) => { out: State | null }, label: string | null) => {
    const t: Target = { label, loop: true, outer: new Set(st.vars.keys()), breaks: [], continues: [] };
    targets.push(t);
    let entry = st.copy(), exits: State[] = [];
    // Twice is enough: a second turn starts from whatever the first one left.
    for (let i = 0; i < 2; i++) {
      const s = entry.copy(); t.breaks = []; t.continues = [];
      const { out } = turn(s);
      const back = [s, ...t.continues].reduce(join);
      exits = [...(out ? [out] : []), ...t.breaks];
      if (back.dead) break;
      entry = join(st, back);
    }
    targets.pop();
    const dead = new State(); dead.dead = true;
    set(st, exits.reduce(join, dead));
    void n;
  };
  const always = (e: ts.Expression | undefined) => !e || e.kind === ts.SyntaxKind.TrueKeyword;
  const jump = (n: ts.BreakStatement | ts.ContinueStatement, st: State) => {
    const go = ts.isContinueStatement(n), t = [...targets].reverse().find(t => (n.label ? t.label === n.label.text : go ? t.loop : true));
    if (t) { leave(n, st, s => !t.outer.has(s)); (go ? t.continues : t.breaks).push(st.copy()); }
    st.dead = true;
  };
  const stmt = (n: ts.Statement, st: State, label: string | null = null): void => {
    if (ts.isBlock(n)) return block(n.statements, st, n.getLastToken(sf) ?? n);
    if (ts.isLabeledStatement(n)) return stmt(n.statement, st, n.label.text);
    if (ts.isVariableStatement(n)) return declareAll(n.declarationList, st);
    if (ts.isExpressionStatement(n)) {
      expr(n.expression, st);
      const e = ts.isAwaitExpression(n.expression) ? n.expression.expression : n.expression, t = checker.getTypeAtLocation(n.expression);
      if (!ts.isBinaryExpression(e) && onceKind(t) === "once") { found = true; say(n, "this makes a value that has to be used, and drops it"); }
      return;
    }
    if (ts.isReturnStatement(n)) { if (n.expression) { expr(n.expression, st); if (kindOf(n.expression)) found = true; } leave(n, st); st.dead = true; return; }
    if (ts.isThrowStatement(n)) { expr(n.expression, st); st.dead = true; return; }
    if (ts.isBreakStatement(n) || ts.isContinueStatement(n)) return jump(n, st);
    if (ts.isIfStatement(n)) { const [a, b] = cond(n.expression, st); stmt(n.thenStatement, a); if (n.elseStatement) stmt(n.elseStatement, b); return set(st, join(a, b)); }
    if (ts.isWhileStatement(n)) return loop(n, st, s => { const [yes, no] = cond(n.expression, s); set(s, yes); stmt(n.statement, s); return { out: always(n.expression) ? null : no }; }, label);
    if (ts.isDoStatement(n)) return loop(n, st, s => { stmt(n.statement, s); if (s.dead) return { out: null }; const [yes, no] = cond(n.expression, s); set(s, yes); return { out: always(n.expression) ? null : no }; }, label);
    if (ts.isForStatement(n)) {
      if (n.initializer) { if (ts.isVariableDeclarationList(n.initializer)) declareAll(n.initializer, st); else expr(n.initializer, st); }
      return loop(n, st, s => { let out: State | null = null; if (n.condition) { const [yes, no] = cond(n.condition, s); set(s, yes); out = no; } stmt(n.statement, s); if (!s.dead && n.incrementor) expr(n.incrementor, s); return { out }; }, label);
    }
    if (ts.isForOfStatement(n) || ts.isForInStatement(n)) {
      expr(n.expression, st);
      return loop(n, st, s => {
        const out = s.copy(), before = new Set(s.vars.keys());
        if (ts.isVariableDeclarationList(n.initializer)) for (const d of n.initializer.declarations) declare(d.name, s);
        stmt(n.statement, s);
        leave(n.statement, s, v => !before.has(v)); for (const v of [...s.vars.keys()]) if (!before.has(v)) s.vars.delete(v);
        return { out };
      }, label);
    }
    if (ts.isSwitchStatement(n)) {
      expr(n.expression, st);
      const t: Target = { label, loop: false, outer: new Set(st.vars.keys()), breaks: [], continues: [] }, dead = new State(); dead.dead = true;
      targets.push(t);
      let through: State = dead;
      for (const c of n.caseBlock.clauses) { through = join(st, through); block(c.statements, through, c); }
      targets.pop();
      const type = checker.getTypeAtLocation(n.expression), all = n.caseBlock.clauses.some(ts.isDefaultClause) || (type.isUnion() && n.caseBlock.clauses.length >= type.types.length);
      return set(st, [through, ...t.breaks, ...(all ? [] : [st.copy()])].reduce(join, dead));
    }
    if (ts.isTryStatement(n)) {
      const before = st.copy(), body = st.copy();
      block(n.tryBlock.statements, body, n.tryBlock);
      const caught = before.copy(), moved = usedIn(n.tryBlock);
      for (const s of moved) if (caught.vars.get(s) === "live") caught.vars.set(s, "tried");
      let end = body;
      if (n.catchClause) { block(n.catchClause.block.statements, caught, n.catchClause.block); end = join(body, caught); }
      if (n.finallyBlock) { const dead = end.dead, f = dead ? before.copy() : end; block(n.finallyBlock.statements, f, n.finallyBlock); if (dead) f.dead = true; end = f; }
      return set(st, end);
    }
    if (ts.isFunctionDeclaration(n)) return expr(n, st);
    ts.forEachChild(n, k => { if (ts.isStatement(k)) stmt(k, st); else expr(k, st); });
  };
  const usedIn = (n: ts.Node): Set<ts.Symbol> => { const s = new Set<ts.Symbol>(), go = (x: ts.Node): void => { if (ts.isIdentifier(x)) { const y = symbol(x); if (y) s.add(y); } ts.forEachChild(x, go); }; go(n); return s; };
  const declareAll = (list: ts.VariableDeclarationList, st: State) => {
    for (const d of list.declarations) {
      if (d.initializer) expr(d.initializer, st);
      // `using` gives the value back at the end of the block by itself.
      if ((list.flags & ts.NodeFlags.AwaitUsing) === ts.NodeFlags.Using || (list.flags & ts.NodeFlags.AwaitUsing) === ts.NodeFlags.AwaitUsing) continue;
      declare(d.name, st, !d.initializer || isNothing(d.initializer) ? "none" : "live");
    }
  };

  const start = new State();
  for (const p of f.parameters) declare(p.name, start);
  if (!f.body) return { found, problems };
  if (ts.isBlock(f.body)) { for (const s of f.body.statements) { if (start.dead) break; stmt(s, start); } leave(f.body.getLastToken(sf) ?? f.body, start); }
  else { expr(f.body, start); if (kindOf(f.body)) found = true; leave(f.body, start); }
  return { found, problems };
}

/** What was lent may be read, changed and passed on. It may not be kept. */
function loan(use: ts.ArrowFunction | ts.FunctionExpression, checker: ts.TypeChecker): Problem[] {
  const sf = use.getSourceFile(), problems: Problem[] = [], lent = new Set<ts.Symbol>(), first = use.parameters[0]?.name;
  const say = (n: ts.Node, message: string) => { problems.push({ file: sf.fileName, line: lineOf(sf, n), message }); };
  if (first) { const add = (b: ts.BindingName): void => { if (ts.isIdentifier(b)) { const s = checker.getSymbolAtLocation(b); if (s) lent.add(s); } else for (const e of b.elements) if (ts.isBindingElement(e)) add(e.name); }; add(first); }
  if (use.modifiers?.some(m => m.kind === ts.SyntaxKind.AsyncKeyword)) say(use, "a loan can't last across an await");
  const root = (n: ts.Node): ts.Identifier | null => {
    while (ts.isPropertyAccessExpression(n) || ts.isElementAccessExpression(n) || ts.isNonNullExpression(n) || ts.isParenthesizedExpression(n) || ts.isAsExpression(n)) n = n.expression;
    if (!ts.isIdentifier(n)) return null;
    const s = ts.isShorthandPropertyAssignment(n.parent) ? checker.getShorthandAssignmentValueSymbol(n.parent) : checker.getSymbolAtLocation(n);
    return s && lent.has(s) ? n : null;
  };
  const F = ts.TypeFlags, simple = (t: ts.Type): boolean => (t.isUnion() ? t.types.every(simple) : !!(t.flags & (F.StringLike | F.NumberLike | F.BooleanLike | F.BigIntLike | F.Null | F.Undefined | F.Void | F.ESSymbolLike)));
  const escapes = (n: ts.Node): boolean => {
    if (ts.isParenthesizedExpression(n)) return escapes(n.expression);
    if (ts.isConditionalExpression(n)) return escapes(n.whenTrue) || escapes(n.whenFalse);
    if (ts.isObjectLiteralExpression(n)) return n.properties.some(p => (ts.isPropertyAssignment(p) ? escapes(p.initializer) : ts.isShorthandPropertyAssignment(p) ? escapes(p.name) : false));
    if (ts.isArrayLiteralExpression(n)) return n.elements.some(escapes);
    return root(n) !== null && !simple(checker.getTypeAtLocation(n));
  };
  const visit = (n: ts.Node, inner: boolean): void => {
    if (ts.isReturnStatement(n) && !inner && n.expression && escapes(n.expression)) say(n, "this returns what was only lent. Return a copy");
    if (ts.isVariableDeclaration(n) && n.initializer && ts.isIdentifier(n.name) && escapes(n.initializer)) { const s = checker.getSymbolAtLocation(n.name); if (s) lent.add(s); }
    if (ts.isBinaryExpression(n) && n.operatorToken.kind === ts.SyntaxKind.EqualsToken && escapes(n.right) && !root(n.left)) say(n, "this keeps what was only lent. Keep a copy");
    if (ts.isCallExpression(n) && ts.isPropertyAccessExpression(n.expression) && ["push", "unshift", "add", "set"].includes(n.expression.name.text) && !root(n.expression) && n.arguments.some(escapes)) say(n, "this keeps what was only lent. Keep a copy");
    if (ts.isFunctionLike(n) && n !== use) {
      const p = n.parent, now = ts.isCallExpression(p) && ts.isPropertyAccessExpression(p.expression) && atOnce.has(p.expression.name.text);
      if (!now) { const look = (x: ts.Node): void => { if (ts.isIdentifier(x) && root(x)) say(x, `${x.text} was only lent, and this function could run after the loan is over`); ts.forEachChild(x, look); }; ts.forEachChild(n, look); return; }
      return ts.forEachChild(n, k => visit(k, true));
    }
    ts.forEachChild(n, k => visit(k, inner));
  };
  if (ts.isBlock(use.body)) visit(use.body, false); else { if (escapes(use.body)) say(use.body, "this returns what was only lent. Return a copy"); visit(use.body, false); }
  return problems;
}
