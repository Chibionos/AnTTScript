// What a component file does, with everything that is only looks or wording left
// out. Two files with the same shape behave the same, whatever their classes.
import { createHash } from "node:crypto";
import ts from "ts-ast";

// Marks for styling and tests. None of them changes what a component does.
const LOOKS = /^(className|class|style|data-(slot|variant|size|sidebar|spacing|testid|part)|classNames)$/;
const ICONS = /lucide|tabler|icon|phosphor|hugeicons|remixicon/i;

/** Every top-level name in the file, with a hash of what it does. */
export function shapes(code, file = "x.tsx") {
  let js;
  try { js = ts.transpileModule(code, { fileName: file, compilerOptions: { target: ts.ScriptTarget.ESNext, module: ts.ModuleKind.ESNext, jsx: ts.JsxEmit.Preserve, verbatimModuleSyntax: false } }).outputText; } catch { return null; }
  const sf = ts.createSourceFile("x.jsx", js, ts.ScriptTarget.Latest, true, ts.ScriptKind.JSX), icons = new Set(), from = [], out = {};
  for (const s of sf.statements) if (ts.isImportDeclaration(s)) {
    const mod = s.moduleSpecifier.text; from.push(mod);
    const names = [s.importClause?.name, ...(s.importClause?.namedBindings?.elements?.map(e => e.name) ?? [])].filter(Boolean).map(n => n.text);
    if (ICONS.test(mod)) names.forEach(n => icons.add(n));
  }
  const say = n => {
    if (n.word) return n.word;
    if (ts.isJsxElement(n) || ts.isJsxSelfClosingElement(n)) {
      const open = ts.isJsxElement(n) ? n.openingElement : n, tag = open.tagName.getText(sf);
      if (icons.has(tag) || tag === "IconPlaceholder") return "<icon/>";
      const parts = []; let run = [];
      // Attributes between two spreads can come in any order.
      for (const a of open.attributes.properties) {
        if (ts.isJsxSpreadAttribute(a)) { parts.push(...run.sort(), say(a)); run = []; continue; }
        const name = a.name.getText(sf);
        if (!LOOKS.test(name)) run.push(`${name}=${a.initializer ? say(a.initializer) : "true"}`);
      }
      parts.push(...run.sort());
      const kids = ts.isJsxElement(n) ? n.children.map(say).filter(Boolean).join("") : "";
      return `<${tag.replace(/^React\./, "")} ${parts.join(" ")}>${kids}</>`;
    }
    if (ts.isJsxText(n)) return n.text.trim().replace(/\s+/g, " ");
    if (ts.isJsxExpression(n)) return n.expression ? `{${say(n.expression)}}` : "";
    if (ts.isPropertyAccessExpression(n) && n.expression.getText(sf) === "React") return n.name.text;
    if (ts.isCallExpression(n) && /^(cn|cva|clsx|cx|twMerge|buttonVariants|toggleVariants)$/.test(n.expression.getText(sf))) return "looks()";
    if (ts.isStringLiteralLike(n)) return JSON.stringify(n.text);
    // `className` in the props of a component is taken out where it's named and where it's used.
    if ((ts.isBindingElement(n) || ts.isPropertyAssignment(n) || ts.isShorthandPropertyAssignment(n)) && LOOKS.test((n.propertyName ?? n.name).getText(sf).replace(/["']/g, ""))) return "";
    if (ts.isExpressionStatement(n) && /\.displayName\s*=/.test(n.getText(sf))) return "";
    if (ts.isParenthesizedExpression(n)) return say(n.expression);
    if (!n.getChildCount(sf)) return n.kind === ts.SyntaxKind.SemicolonToken || n.kind === ts.SyntaxKind.CommaToken ? "" : n.getText(sf);
    return n.getChildren(sf).map(say).filter(Boolean).join(" ");
  };
  // `const A = p => <x/>` and `function A(p) { return <x/> }` are the same.
  const body = f => { const b = f.body; return ts.isBlock(b) ? [...f.parameters, b] : [...f.parameters, { kind: -1, getChildCount: () => 1, getChildren: () => [{ word: "{ return" }, b, { word: "}" }] }]; };
  const add = (name, n) => { const s = say(n).replace(/\s+/g, " "); out[name] = createHash("sha256").update(s).digest("hex").slice(0, 12); if (add.text) add.text[name] = s; };
  if (shapes.debug) add.text = shapes.debug;
  for (const s of sf.statements) {
    if (ts.isFunctionDeclaration(s) && s.name) add(s.name.text, { kind: -1, getChildCount: () => 1, getChildren: () => [...s.parameters, s.body].filter(Boolean) });
    else if (ts.isVariableStatement(s)) for (const d of s.declarationList.declarations) if (ts.isIdentifier(d.name) && d.initializer) add(d.name.text, ts.isArrowFunction(d.initializer) || ts.isFunctionExpression(d.initializer) ? { kind: -1, getChildCount: () => 1, getChildren: () => body(d.initializer) } : d.initializer);
  }
  return { parts: out, exports: exported(sf), base: from.some(m => m.startsWith("@base-ui")) ? "base" : from.some(m => /^(@radix-ui\/|radix-ui$)/.test(m)) ? "radix" : from.some(m => /react-aria/.test(m)) ? "aria" : "none", from };
}
function exported(sf) {
  const names = new Set();
  for (const s of sf.statements) {
    if (ts.isExportDeclaration(s) && s.exportClause?.elements) for (const e of s.exportClause.elements) names.add(e.name.text);
    else if (s.modifiers?.some(m => m.kind === ts.SyntaxKind.ExportKeyword)) { if (s.name) names.add(s.name.text); else for (const d of s.declarationList?.declarations ?? []) names.add(d.name.getText(sf)); }
  }
  return [...names];
}
