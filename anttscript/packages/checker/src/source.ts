// Reads promises out of a TypeScript file, rewrites them for the checker, and
// strips them for shipping.
import ts from "ts-ast";
import { marksFor } from "./cover.ts";

export const promiseNames = ["requires", "ensures", "keeps", "law", "ghost", "policy", "contract", "total", "throwsOnlyIf", "decreases", "claim", "assume", "exact", "effects", "calls", "canceled", "order", "equality", "guard"] as const;
const erased = new Set<string>(promiseNames.filter(n => !["requires", "ghost", "contract"].includes(n)));
/** These stand for the value itself once the code ships. */
const seeThrough = new Set(["once", "atMostOnce", "take"]);
const works = new Set(["lend"]);

export interface Problem { file: string; line: number; message: string }
export const plural = (n: number, word: string): string => `${n.toLocaleString("en-US")} ${word}${n === 1 ? "" : "s"}`;
export const lineOf = (sf: ts.SourceFile, node: ts.Node): number => sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1;
export const parse = (file: string, text: string): ts.SourceFile =>
  ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, file.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);

/** Local name to promise name, for whatever this file imports from "anttscript". */
export function imported(sf: ts.SourceFile): Map<string, string> {
  const out = new Map<string, string>();
  for (const s of sf.statements) if (ts.isImportDeclaration(s) && ts.isStringLiteral(s.moduleSpecifier) && s.moduleSpecifier.text === "anttscript") {
    const b = s.importClause?.namedBindings;
    if (b && ts.isNamedImports(b)) for (const e of b.elements) out.set(e.name.text, (e.propertyName ?? e.name).text);
  }
  return out;
}
export function promiseCall(node: ts.Node, names: Map<string, string>): { name: string; call: ts.CallExpression } | null {
  const e = ts.isExpressionStatement(node) ? node.expression : node;
  if (!ts.isCallExpression(e) || !ts.isIdentifier(e.expression)) return null;
  const name = names.get(e.expression.text);
  return name ? { name, call: e } : null;
}
export const functionName = (f: ts.Node): string => {
  if ((ts.isFunctionDeclaration(f) || ts.isFunctionExpression(f) || ts.isMethodDeclaration(f)) && f.name) return f.name.getText();
  if (f.parent && ts.isVariableDeclaration(f.parent) && ts.isIdentifier(f.parent.name)) return f.parent.name.text;
  return "(anonymous)";
};
export const enclosing = (n: ts.Node): ts.FunctionLikeDeclaration | null => {
  for (let p = n.parent; p; p = p.parent) if (ts.isFunctionDeclaration(p) || ts.isFunctionExpression(p) || ts.isArrowFunction(p) || ts.isMethodDeclaration(p)) return p;
  return null;
};

export const isAsync = (f: ts.Node): boolean => ts.canHaveModifiers(f) && !!ts.getModifiers(f)?.some(m => m.kind === ts.SyntaxKind.AsyncKeyword);
type Edit = { from: number; to: number; text: string };
function apply(text: string, edits: Edit[]): string {
  // Inner edits are written by nesting: later starts go first.
  let out = text;
  for (const e of [...edits].sort((a, b) => b.from - a.from || b.to - a.to)) out = out.slice(0, e.from) + e.text + out.slice(e.to);
  return out;
}
const blank = (s: string) => s.replace(/[^\r\n]/g, " ");

/**
 * Removes every promise and leaves the rest of the file where it was, so line
 * and column numbers stay right. `requires` stays unless it was proved.
 */
export function strip(file: string, text: string, options: { dropRequires?: boolean } = {}): string {
  const sf = parse(file, text), names = imported(sf), edits: Edit[] = [];
  const gone = (promise: string) => erased.has(promise) || promise === "ghost" || promise === "reveal" || promise === "todo" || seeThrough.has(promise) || (promise === "requires" && options.dropRequires === true);
  const wipe = (n: ts.Node) => {
    const from = n.getStart(sf), to = n.getEnd(), body = text.slice(from, to);
    // Keep one ";" so the line before can't run into the line after.
    edits.push({ from, to, text: body.length ? ";" + blank(body.slice(1)) : "" });
  };
  const visit = (n: ts.Node): void => {
    if (ts.isExpressionStatement(n)) { const p = promiseCall(n, names); if (p && gone(p.name) && !seeThrough.has(p.name)) return wipe(n); }
    const through = ts.isCallExpression(n) ? promiseCall(n, names) : null;
    if (through && seeThrough.has(through.name)) {
      // take(x) becomes (x). A ";" keeps it from joining the line before.
      const from = n.getStart(sf), to = through.call.arguments.pos - 1, starts = ts.isExpressionStatement(n.parent);
      edits.push({ from, to, text: starts ? ";" + blank(text.slice(from + 1, to)) : blank(text.slice(from, to)) });
    }
    if (ts.isVariableStatement(n)) {
      const all = n.declarationList.declarations.map(d => d.initializer && promiseCall(d.initializer, names)?.name === "ghost");
      if (all.length && all.every(Boolean)) return wipe(n);
      if (all.some(Boolean)) throw new Error(`${file}:${lineOf(sf, n)} put each ghost value in its own statement`);
    }
    ts.forEachChild(n, visit);
  };
  visit(sf);
  for (const s of sf.statements) if (ts.isImportDeclaration(s) && ts.isStringLiteral(s.moduleSpecifier) && s.moduleSpecifier.text === "anttscript") {
    const b = s.importClause?.namedBindings;
    if (!b || !ts.isNamedImports(b)) continue;
    const isType = (e: ts.ImportSpecifier) => e.isTypeOnly || !(promiseNames as readonly string[]).concat("reveal", "todo", ...seeThrough, ...works).includes((e.propertyName ?? e.name).text);
    if (b.elements.every(e => isType(e) || gone((e.propertyName ?? e.name).text))) wipe(s);
    else for (const [i, e] of b.elements.entries()) if (gone((e.propertyName ?? e.name).text)) {
      const to = i < b.elements.length - 1 ? b.elements[i + 1]!.getStart(sf) : e.getEnd();
      edits.push({ from: e.getStart(sf), to, text: blank(text.slice(e.getStart(sf), to)) });
    }
  }
  return apply(text, edits);
}

/**
 * Rewrites promises so they can run. `ensures` moves to every return, because
 * at the top of the function there is no result yet.
 */
export function instrument(file: string, text: string): string {
  const sf = parse(file, text), names = imported(sf), edits: Edit[] = [];
  const id = JSON.stringify(file), put = (at: number, t: string) => edits.push({ from: at, to: at, text: t });
  const last = (c: ts.CallExpression, extra: string) => put(c.getEnd() - 1, `${c.arguments.length && !c.arguments.hasTrailingComma ? ", " : ""}${extra}`);
  const home = (n: ts.Node) => { const f = enclosing(n); return JSON.stringify(f ? functionName(f) : "?"); };
  let n = 0;
  /** The loop or function whose turns a `decreases` counts. */
  const turns = (node: ts.Node): ts.Node | null => { for (let p = node.parent; p; p = p.parent) if (ts.isFunctionLike(p) || ts.isIterationStatement(p, false)) return p; return null; };
  const visit = (node: ts.Node): void => {
    const p = ts.isExpressionStatement(node) ? promiseCall(node, names) : null;
    if (p?.name === "keeps" || p?.name === "policy") last(p.call, `${JSON.stringify(p.call.typeArguments?.[0]?.getText(sf) ?? "?")}, ${id}`);
    else if (p && ["law", "order", "guard"].includes(p.name)) last(p.call, id);
    else if (p?.name === "equality") last(p.call, p.call.arguments.length < 3 ? `null, ${id}` : id);
    else if (p && ["requires", "throwsOnlyIf", "claim", "calls", "canceled"].includes(p.name)) last(p.call, home(node));
    else if (p?.name === "total") last(p.call, p.call.arguments.length ? home(node) : `true, ${home(node)}`);
    else if (p?.name === "decreases") {
      const t = turns(node), v = `__antt_turn_${n++}`;
      edits.push({ from: node.getStart(sf), to: p.call.arguments.pos, text: `__antt_decreases(${v}, ` });
      put(p.call.getEnd() - 1, `, ${home(node)}`);
      if (t && ts.isIterationStatement(t, false)) { put((ts.isLabeledStatement(t.parent) ? t.parent : t).getStart(sf), `{ const ${v} = {}; `); put(t.getEnd(), " }"); }
      else if (t && ts.isFunctionLike(t) && "body" in t && t.body && ts.isBlock(t.body as ts.Node)) {
        // A call to itself starts from the measure of the call it came from.
        const f = t as ts.FunctionDeclaration, body = f.body!;
        put(body.getStart(sf) + 1, ` const ${v} = { last: ${v}_of.at(-1)?.last }; ${v}_of.push(${v}); try {`);
        put(body.getEnd() - 1, ` } finally { ${v}_of.pop(); } `);
        edits.push({ from: text.length, to: text.length, text: `\nvar ${v}_of; ` });
        edits.push({ from: 0, to: 0, text: `${v}_of = []; ` });
      }
    } else if (p?.name === "ensures") {
      const f = enclosing(node), rules = p.call.arguments[0];
      if (!f?.body || !ts.isBlock(f.body) || !rules) throw new Error(`${file}:${lineOf(sf, node)} ensures() belongs inside a function`);
      const v = `__antt_rules_${n++}`, where = JSON.stringify(functionName(f)), wait = isAsync(f) ? "await " : "";
      edits.push({ from: node.getStart(sf), to: rules.getStart(sf), text: `const ${v} = (` });
      edits.push({ from: rules.getEnd(), to: node.getEnd(), text: `);` });
      const returns = (x: ts.Node): void => {
        if (x !== f && ts.isFunctionLike(x)) return;
        if (ts.isReturnStatement(x)) {
          if (x.expression) { put(x.expression.getStart(sf), `__antt_ensured(${v}, ${where}, ${wait}(`); put(x.expression.getEnd(), "))"); }
          else edits.push({ from: x.getStart(sf), to: x.getEnd(), text: `return __antt_ensured(${v}, ${where}, undefined);` });
        }
        ts.forEachChild(x, returns);
      };
      returns(f.body);
      put(f.body.getEnd() - 1, `\n__antt_ensured(${v}, ${where}, undefined);`);
    }
    // Count turns and calls, so a loop that never ends is reported instead of hanging.
    if (ts.isIterationStatement(node, false)) {
      if (ts.isBlock(node.statement)) put(node.statement.getStart(sf) + 1, " __antt_step();");
      else { put(node.statement.getStart(sf), "{ __antt_step(); "); put(node.statement.getEnd(), " }"); }
    } else if (ts.isFunctionLike(node) && "body" in node && node.body && ts.isBlock(node.body as ts.Node)) put((node.body as ts.Block).getStart(sf) + 1, " __antt_step();");
    ts.forEachChild(node, visit);
  };
  visit(sf);
  for (const m of marksFor(sf)) put(m.at, m.text);
  return `import { __ensured as __antt_ensured, __step as __antt_step, __decreases as __antt_decreases } from "anttscript"; ` + apply(text, edits);
}
/** The same marks in a contract file, which has no promises of its own to rewrite. */
export function withMarks(file: string, text: string): string {
  return apply(text, marksFor(parse(file, text)).map(m => ({ from: m.at, to: m.at, text: m.text })));
}
/** Top-level names the checker needs to reach, exported or not. */
export function topLevel(sf: ts.SourceFile): string[] {
  const out: string[] = [];
  for (const s of sf.statements) {
    if (ts.isFunctionDeclaration(s) && s.name && s.body) out.push(s.name.text);
    if (ts.isVariableStatement(s) && !s.modifiers?.some(m => m.kind === ts.SyntaxKind.DeclareKeyword)) for (const d of s.declarationList.declarations) if (ts.isIdentifier(d.name)) out.push(d.name.text);
  }
  return out;
}

const impure = /^(console|Math\.random|Date\.now|fetch|localStorage|sessionStorage|document|window|performance|crypto)\b/;
/** Things that compile and would still make a promise lie. */
export function lint(sf: ts.SourceFile, checker: ts.TypeChecker): Problem[] {
  const names = imported(sf), out: Problem[] = [];
  const say = (n: ts.Node, message: string) => out.push({ file: sf.fileName, line: lineOf(sf, n), message });
  const pure = (n: ts.Node, promise: string): void => {
    if (ts.isBinaryExpression(n) && n.operatorToken.kind >= ts.SyntaxKind.FirstAssignment && n.operatorToken.kind <= ts.SyntaxKind.LastAssignment) say(n, `${promise} changes something. A promise is erased, so it must not do any work`);
    if ((ts.isPrefixUnaryExpression(n) || ts.isPostfixUnaryExpression(n)) && (n.operator === ts.SyntaxKind.PlusPlusToken || n.operator === ts.SyntaxKind.MinusMinusToken)) say(n, `${promise} changes something. A promise is erased, so it must not do any work`);
    if (ts.isDeleteExpression(n) || ts.isAwaitExpression(n) || ts.isYieldExpression(n)) say(n, `${promise} can't use ${n.getText(sf).split(" ")[0]}`);
    if (ts.isCallExpression(n)) {
      const callee = n.expression.getText(sf);
      if (impure.test(callee)) say(n, `${promise} calls ${callee}, which has an effect or changes from run to run`);
      if (/\.(push|pop|shift|unshift|splice|sort|reverse|fill|copyWithin|set|add|clear)$/.test(callee)) say(n, `${promise} calls ${callee}, which changes its input`);
    }
    ts.forEachChild(n, c => pure(c, promise));
  };
  const visit = (n: ts.Node): void => {
    const p = promiseCall(n, names);
    if (p && (promiseNames as readonly string[]).includes(p.name) && p.name !== "contract" && ts.isCallExpression(n)) {
      for (const a of n.arguments) if (!(ts.isIdentifier(a) || ts.isLiteralExpression(a))) pure(a, p.name);
      const f = enclosing(n);
      if (["order", "equality", "guard"].includes(p.name) && !n.typeArguments?.length) say(n, `${p.name} needs its type, such as ${p.name}<Row>(...)`);
      if ((p.name === "keeps" || p.name === "policy") && !n.typeArguments?.length) say(n, `${p.name} needs its type, such as ${p.name}<Gallery>(...)`);
      if (p.name === "ensures" && f) {
        const given = n.typeArguments?.[0], sig = checker.getSignatureFromDeclaration(f);
        if (!given) say(n, "ensures needs the result type, such as ensures<Gallery>(...)");
        else if (sig) {
          const a = checker.getTypeFromTypeNode(given), declared = checker.getReturnTypeOfSignature(sig), r = isAsync(f) ? checker.getAwaitedType(declared) ?? declared : declared;
          if (!checker.isTypeAssignableTo(r, a) || !checker.isTypeAssignableTo(a, r)) say(n, `ensures<${given.getText(sf)}> doesn't match what ${functionName(f)} returns (${checker.typeToString(r)})`);
        }
        const params = new Set(f.parameters.map(x => x.name.getText(sf)));
        const reassigned = (x: ts.Node): void => {
          if (ts.isBinaryExpression(x) && x.operatorToken.kind >= ts.SyntaxKind.FirstAssignment && x.operatorToken.kind <= ts.SyntaxKind.LastAssignment && ts.isIdentifier(x.left) && params.has(x.left.text)) say(x, `${functionName(f)} reassigns ${x.left.text}, so its promises no longer talk about the old value`);
          ts.forEachChild(x, reassigned);
        };
        if (f.body) reassigned(f.body);
      }
    }
    ts.forEachChild(n, visit);
  };
  visit(sf);
  return out;
}

/** A component built from anttscript/layout takes tokens. A raw style would slip past them. */
export function rawStyles(sf: ts.SourceFile): Problem[] {
  const uses = sf.statements.some(s => ts.isImportDeclaration(s) && ts.isStringLiteral(s.moduleSpecifier) && s.moduleSpecifier.text === "anttscript/layout");
  const out: Problem[] = [];
  const visit = (n: ts.Node): void => {
    if (ts.isJsxAttribute(n) && ["style", "className", "dangerouslySetInnerHTML"].includes(n.name.getText(sf))) out.push({ file: sf.fileName, line: lineOf(sf, n), message: `${n.name.getText(sf)} goes around the design tokens, so the contract can't vouch for this element` });
    ts.forEachChild(n, visit);
  };
  if (uses) visit(sf);
  return out;
}
