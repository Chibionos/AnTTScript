// Finds the parts of a rule that never ran. `!open || focused` is true all day
// for a menu that never opens, so a rule only counts as kept once each of its
// parts has been used at least once.
import ts from "ts-ast";
import { enclosing, functionName, imported, lineOf, promiseCall } from "./source.ts";

export interface Region { id: string; kind: "ensures" | "keeps" | "canceled" | "calls" | "law" | "claim" | "contract"; rule: string; /** The function or type it is about. */ owner: string; line: number; text: string; how: "value" | "body" | "after"; from: number; to: number }
declare global { var __antt_ran: Set<string> | undefined }

/** A part that only says yes or no makes no claim of its own, so it needn't run. */
const constant = (n: ts.Node | undefined): boolean => {
  if (!n) return true;
  if (ts.isParenthesizedExpression(n)) return constant(n.expression);
  if (ts.isBlock(n)) return n.statements.length === 0 || (n.statements.length === 1 && constant(n.statements[0]));
  if (ts.isReturnStatement(n)) return constant(n.expression);
  return n.kind === ts.SyntaxKind.TrueKeyword || n.kind === ts.SyntaxKind.FalseKeyword || n.kind === ts.SyntaxKind.ContinueStatement || n.kind === ts.SyntaxKind.BreakStatement;
};
const leaves = (n: ts.Node): boolean => (ts.isBlock(n) ? n.statements.some(leaves) : ts.isReturnStatement(n) || ts.isContinueStatement(n) || ts.isBreakStatement(n));

/** The parts of every rule in a file, in the order they are written, so that two forms of one file agree on their numbers. */
export function regionsOf(sf: ts.SourceFile): Region[] {
  const names = imported(sf), out: Region[] = [];
  let at: Pick<Region, "kind" | "rule" | "owner">;
  const mark = (n: ts.Node, how: Region["how"], always = false) => {
    if (!always && constant(n)) return;
    const from = n.getStart(sf), text = n.getText(sf).replace(/\s+/g, " ");
    out.push({ ...at, id: `${sf.fileName}#${out.length}`, line: lineOf(sf, n), text: text.length > 90 ? `${text.slice(0, 90)}…` : text, how, from, to: n.getEnd() });
  };
  const inside = (n: ts.Node, top = false): void => {
    if (ts.isBinaryExpression(n) && (n.operatorToken.kind === ts.SyntaxKind.BarBarToken || n.operatorToken.kind === ts.SyntaxKind.AmpersandAmpersandToken)) mark(n.right, "value");
    else if (ts.isConditionalExpression(n)) { mark(n.whenTrue, "value"); mark(n.whenFalse, "value"); }
    else if (ts.isFunctionLike(n) && !top && "body" in n && n.body) mark(n.body as ts.Node, ts.isBlock(n.body as ts.Node) ? "body" : "value");
    else if (ts.isIfStatement(n)) { mark(n.thenStatement, "body"); if (n.elseStatement) mark(n.elseStatement, "body"); }
    else if (ts.isIterationStatement(n, false)) mark(n.statement, "body");
    else if (ts.isBlock(n)) for (const [i, s] of n.statements.entries()) if (i && ts.isIfStatement(n.statements[i - 1]!) && leaves((n.statements[i - 1] as ts.IfStatement).thenStatement)) mark(s, "after");
    ts.forEachChild(n, c => inside(c));
  };
  const rule = (kind: Region["kind"], owner: string, name: string, how: ts.Node | undefined) => { if (!how) return; at = { kind, owner, rule: name }; inside(how, true); };
  const rules = (kind: Region["kind"], owner: string, o: ts.Node | undefined, word = "") => {
    if (!o || !ts.isObjectLiteralExpression(o)) return;
    for (const p of o.properties) if (ts.isPropertyAssignment(p)) rule(kind, owner, nameOf(p.name) + word, p.initializer); else if (ts.isMethodDeclaration(p)) rule(kind, owner, nameOf(p.name) + word, p);
  };
  const nameOf = (n: ts.PropertyName) => (ts.isStringLiteralLike(n) ? n.text : n.getText(sf));
  const prop = (o: ts.Node | undefined, name: string) => (o && ts.isObjectLiteralExpression(o) ? o.properties.find((p): p is ts.PropertyAssignment => ts.isPropertyAssignment(p) && nameOf(p.name) === name)?.initializer : undefined);
  const visit = (n: ts.Node): void => {
    const p = ts.isExpressionStatement(n) ? promiseCall(n, names) : null, f = enclosing(n), home = f ? functionName(f) : "?";
    if (p) {
      const [a, b] = p.call.arguments;
      if (p.name === "ensures") rules("ensures", home, a);
      else if (p.name === "keeps") rules("keeps", p.call.typeArguments?.[0]?.getText(sf) ?? "?", a);
      else if (p.name === "canceled") rules("canceled", home, a, " once canceled");
      else if (p.name === "calls") { rules("calls", home, prop(a, "always")); rules("calls", home, prop(a, "end")); }
      else if (p.name === "law") rule("law", "law", a && ts.isStringLiteralLike(a) ? a.text : "law", b);
      else if (p.name === "claim" && b) { at = { kind: "claim", owner: home, rule: a && ts.isStringLiteralLike(a) ? a.text : "claim" }; mark(b, "value", true); inside(b); }
    }
    if (ts.isCallExpression(n) && ts.isIdentifier(n.expression) && names.get(n.expression.text) === "contract") {
      const c = n.arguments[1], life = prop(c, "life");
      rules("contract", "life", prop(life, "keeps")); rules("contract", "life", prop(life, "calls")); rules("contract", "layout", prop(prop(c, "layout"), "promises"));
    }
    ts.forEachChild(n, visit);
  };
  visit(sf);
  return out;
}
/** What to add to the text so that each part says when it runs. */
export function marksFor(sf: ts.SourceFile): { at: number; text: string }[] {
  return regionsOf(sf).flatMap(r => {
    const say = `globalThis.__antt_ran?.add(${JSON.stringify(r.id)})`;
    return r.how === "value" ? [{ at: r.from, text: `(${say}, (` }, { at: r.to, text: "))" }] : r.how === "body" ? [{ at: r.from, text: `{ ${say}; ` }, { at: r.to, text: " }" }] : [{ at: r.from, text: `${say}; ` }];
  });
}
export const neverRan = (all: Region[], ran: Set<string>): Region[] => all.filter(r => !ran.has(r.id));
export const sayUnmet = (r: Region): string => `${r.kind === "claim" ? "nothing that was tried gets as far as this claim" : `nothing that was tried reaches \`${r.text}\`, on line ${r.line}`}. Either the case never came up, or the rule doesn't need that part`;
