// Rattle asks for a proof of every +, /, a[i] and cast. Inside a function that
// says exact(), each of these runs with its rule switched on.
import ts from "ts-ast";
import { enclosing, functionName, imported, lineOf, promiseCall } from "./source.ts";
import type { Problem } from "./source.ts";

const ops = new Map<ts.SyntaxKind, string>([[ts.SyntaxKind.PlusToken, "+"], [ts.SyntaxKind.MinusToken, "-"], [ts.SyntaxKind.AsteriskToken, "*"], [ts.SyntaxKind.SlashToken, "/"], [ts.SyntaxKind.PercentToken, "%"], [ts.SyntaxKind.AsteriskAsteriskToken, "**"], [ts.SyntaxKind.LessThanLessThanToken, "<<"], [ts.SyntaxKind.GreaterThanGreaterThanToken, ">>"], [ts.SyntaxKind.GreaterThanGreaterThanGreaterThanToken, ">>>"]]);
const updates = new Map<ts.SyntaxKind, string>([[ts.SyntaxKind.PlusEqualsToken, "+"], [ts.SyntaxKind.MinusEqualsToken, "-"], [ts.SyntaxKind.AsteriskEqualsToken, "*"], [ts.SyntaxKind.SlashEqualsToken, "/"], [ts.SyntaxKind.PercentEqualsToken, "%"]]);

const body = (f: ts.Node): ts.Node | undefined => (f as ts.FunctionDeclaration).body;
/** Functions that say exact() themselves. Functions written inside them count too. */
export function exactFunctions(sf: ts.SourceFile): ts.Node[] {
  const names = imported(sf), out: ts.Node[] = [];
  const visit = (n: ts.Node): void => { if (ts.isExpressionStatement(n) && promiseCall(n, names)?.name === "exact") { const f = enclosing(n); if (f) out.push(f); } ts.forEachChild(n, visit); };
  if ([...names.values()].includes("exact")) visit(sf);
  return out;
}

/** The same text, with the arithmetic and list reads of exact functions checked as they run. */
export function exactText(sf: ts.SourceFile, checker: ts.TypeChecker): string {
  const text = sf.text, fs = exactFunctions(sf), names = imported(sf);
  if (!fs.length) return text;
  const isNumber = (n: ts.Node) => !!(checker.getTypeAtLocation(n).flags & ts.TypeFlags.NumberLike) || everyNumber(checker.getTypeAtLocation(n));
  const everyNumber = (t: ts.Type): boolean => t.isUnion() && t.types.every(x => x.flags & ts.TypeFlags.NumberLike);
  const isList = (n: ts.Node) => { const t = checker.getTypeAtLocation(n); return checker.isArrayType(t) || checker.isTupleType(t) || !!(t.flags & ts.TypeFlags.StringLike) || /^(Readonly)?(Uint|Int|Float)\d+/.test(t.symbol?.name ?? ""); };
  const written = (n: ts.Node) => { const p = n.parent; return (ts.isBinaryExpression(p) && p.left === n && p.operatorToken.kind >= ts.SyntaxKind.FirstAssignment && p.operatorToken.kind <= ts.SyntaxKind.LastAssignment) || ts.isDeleteExpression(p); };
  const emit = (n: ts.Node, on: string | null): string => {
    if (fs.includes(n)) on = functionName(n);
    if (on !== null) {
      const where = JSON.stringify(on), num = (op: string, a: string, b: string) => `__antt_num(${JSON.stringify(op)}, ${a}, ${b}, ${where})`;
      if (ts.isExpressionStatement(n) && promiseCall(n, names)) return text.slice(n.getFullStart(), n.getEnd());
      const lead = text.slice(n.getFullStart(), n.getStart(sf));
      if (ts.isBinaryExpression(n) && isNumber(n.left) && isNumber(n.right)) {
        const op = ops.get(n.operatorToken.kind), up = updates.get(n.operatorToken.kind);
        if (op) return lead + num(op, emit(n.left, on), emit(n.right, on));
        if (up) return `${lead}${n.left.getText(sf)} = ${num(up, n.left.getText(sf), emit(n.right, on))}`;
      }
      if ((ts.isPrefixUnaryExpression(n) || ts.isPostfixUnaryExpression(n)) && (n.operator === ts.SyntaxKind.PlusPlusToken || n.operator === ts.SyntaxKind.MinusMinusToken)) {
        const plus = n.operator === ts.SyntaxKind.PlusPlusToken, x = n.operand.getText(sf), next = `(${x} = ${num(plus ? "+" : "-", x, "1")})`;
        return `${lead}${ts.isPrefixUnaryExpression(n) || ts.isExpressionStatement(n.parent) || ts.isForStatement(n.parent) ? next : `(${next} ${plus ? "-" : "+"} 1)`}`;
      }
      if (ts.isElementAccessExpression(n) && !n.questionDotToken && !written(n) && isNumber(n.argumentExpression) && isList(n.expression)) return `${lead}__antt_at(${emit(n.expression, on)}, ${emit(n.argumentExpression, on)}, ${where})`;
    }
    let out = "", at = n.getFullStart();
    const kids: ts.Node[] = [];
    ts.forEachChild(n, k => { kids.push(k); });
    for (const k of kids) { if (k.getFullStart() < at) continue; out += text.slice(at, k.getFullStart()) + emit(k, on); at = k.getEnd(); }
    return out + text.slice(at, n.getEnd());
  };
  return `import { __num as __antt_num, __at as __antt_at } from "anttscript"; ${emit(sf, null)}`;
}

/** A cast says "trust me", so exact() refuses it. */
export function casts(sf: ts.SourceFile, checker: ts.TypeChecker): Problem[] {
  const out: Problem[] = [];
  for (const f of exactFunctions(sf)) {
    const say = (n: ts.Node, message: string) => out.push({ file: sf.fileName, line: lineOf(sf, n), message: `${functionName(f)} is exact, and ${message}` });
    const visit = (n: ts.Node): void => {
      if ((ts.isAsExpression(n) || ts.isTypeAssertionExpression(n)) && !(ts.isTypeReferenceNode(n.type) && n.type.getText(sf) === "const")) say(n, `"as ${n.type.getText(sf)}" is taken on trust. Narrow the value with a test instead`);
      // After __at has checked a read, "!" adds nothing to it and hides nothing.
      if (ts.isNonNullExpression(n) && !(ts.isElementAccessExpression(n.expression) && !n.expression.questionDotToken)) say(n, `"!" is taken on trust. Test for null instead`);
      if (ts.isIdentifier(n) && !ts.isPropertyAccessExpression(n.parent) && checker.getTypeAtLocation(n).flags & ts.TypeFlags.Any && ts.isExpression(n)) say(n, `${n.text} could be anything`);
      ts.forEachChild(n, visit);
    };
    const b = body(f);
    if (b) visit(b);
  }
  return out;
}
