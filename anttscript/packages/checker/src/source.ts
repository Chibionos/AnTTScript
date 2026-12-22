// Reads promises out of a TypeScript file, rewrites them for the checker, and
// strips them for shipping.
import ts from "ts-ast";

export const promiseNames = ["requires", "ensures", "keeps", "law", "ghost", "policy", "contract"] as const;
const erased = new Set(["ensures", "keeps", "law", "policy"]);

export interface Problem { file: string; line: number; message: string }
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
  const gone = (promise: string) => erased.has(promise) || promise === "ghost" || promise === "reveal" || (promise === "requires" && options.dropRequires === true);
  const wipe = (n: ts.Node) => {
    const from = n.getStart(sf), to = n.getEnd(), body = text.slice(from, to);
    // Keep one ";" so the line before can't run into the line after.
    edits.push({ from, to, text: body.length ? ";" + blank(body.slice(1)) : "" });
  };
  const visit = (n: ts.Node): void => {
    if (ts.isExpressionStatement(n)) { const p = promiseCall(n, names); if (p && gone(p.name)) return wipe(n); }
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
    const isType = (e: ts.ImportSpecifier) => e.isTypeOnly || !(promiseNames as readonly string[]).concat("reveal", "useWidth").includes((e.propertyName ?? e.name).text);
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
  if (!names.size) return text;
  const id = JSON.stringify(file);
  let n = 0;
  const visit = (node: ts.Node): void => {
    const p = ts.isExpressionStatement(node) ? promiseCall(node, names) : null;
    if (p?.name === "keeps" || p?.name === "policy") {
      const type = p.call.typeArguments?.[0]?.getText(sf) ?? "?";
      edits.push({ from: p.call.getEnd() - 1, to: p.call.getEnd() - 1, text: `, ${JSON.stringify(type)}, ${id}` });
    } else if (p?.name === "law") edits.push({ from: p.call.getEnd() - 1, to: p.call.getEnd() - 1, text: `, ${id}` });
    else if (p?.name === "requires") {
      const f = enclosing(node);
      edits.push({ from: p.call.getEnd() - 1, to: p.call.getEnd() - 1, text: `, ${JSON.stringify(f ? functionName(f) : "?")}` });
    } else if (p?.name === "ensures") {
      const f = enclosing(node), rules = p.call.arguments[0];
      if (!f?.body || !ts.isBlock(f.body) || !rules) throw new Error(`${file}:${lineOf(sf, node)} ensures() belongs inside a function`);
      const v = `__antt_rules_${n++}`, where = JSON.stringify(functionName(f));
      edits.push({ from: node.getStart(sf), to: rules.getStart(sf), text: `const ${v} = (` });
      edits.push({ from: rules.getEnd(), to: node.getEnd(), text: `);` });
      const returns = (x: ts.Node): void => {
        if (x !== f && ts.isFunctionLike(x)) return;
        if (ts.isReturnStatement(x)) {
          if (x.expression) {
            edits.push({ from: x.expression.getStart(sf), to: x.expression.getStart(sf), text: `__antt_ensured(${v}, ${where}, (` });
            edits.push({ from: x.expression.getEnd(), to: x.expression.getEnd(), text: "))" });
          } else edits.push({ from: x.getStart(sf), to: x.getEnd(), text: `return __antt_ensured(${v}, ${where}, undefined);` });
        }
        ts.forEachChild(x, returns);
      };
      returns(f.body);
      edits.push({ from: f.body.getEnd() - 1, to: f.body.getEnd() - 1, text: `\n__antt_ensured(${v}, ${where}, undefined);` });
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
  return `import { __ensured as __antt_ensured } from "anttscript";` + apply(text, edits);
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
    if (p && p.name !== "contract" && ts.isCallExpression(n)) {
      for (const a of n.arguments) pure(a, p.name);
      const f = enclosing(n);
      if ((p.name === "keeps" || p.name === "policy") && !n.typeArguments?.length) say(n, `${p.name} needs its type, such as ${p.name}<Gallery>(...)`);
      if (p.name === "ensures" && f) {
        const given = n.typeArguments?.[0], sig = checker.getSignatureFromDeclaration(f);
        if (!given) say(n, "ensures needs the result type, such as ensures<Gallery>(...)");
        else if (sig) {
          const a = checker.getTypeFromTypeNode(given), r = checker.getReturnTypeOfSignature(sig);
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
