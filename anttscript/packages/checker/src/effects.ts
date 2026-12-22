// What a function does besides returning a value. In Rattle, code that says
// nothing about IO does none. Here, a function that says effects({...}) is read,
// with everything it calls, and may do only what it names.
import ts from "ts-ast";
import { functionName, imported, lineOf, promiseCall } from "./source.ts";

export type Kind = "network" | "storage" | "clock" | "random" | "timer" | "page" | "log";
export interface Found { kind: Kind | "unknown"; when: "now" | "later"; what: string; file: string; line: number }

const globals: Record<string, Kind> = {
  fetch: "network", XMLHttpRequest: "network", WebSocket: "network", EventSource: "network",
  localStorage: "storage", sessionStorage: "storage", indexedDB: "storage", caches: "storage", cookieStore: "storage",
  performance: "clock", crypto: "random", console: "log",
  setTimeout: "timer", setInterval: "timer", requestAnimationFrame: "timer", requestIdleCallback: "timer", queueMicrotask: "timer",
};
/** Values from the page's own library that hold no state and do nothing. */
const plain = new Set(["URL", "URLSearchParams", "AbortController", "TextEncoder", "TextDecoder", "Blob", "File", "FormData", "Headers", "structuredClone", "DOMRect", "DOMException", "Event", "CustomEvent", "clearTimeout", "clearInterval", "cancelAnimationFrame", "atob", "btoa"]);
/** Methods that call what they're given before they return. */
const atOnce = new Set(["map", "filter", "forEach", "reduce", "reduceRight", "some", "every", "find", "findIndex", "findLast", "findLastIndex", "flatMap", "sort", "toSorted", "from", "replace", "replaceAll", "groupBy", "useMemo", "lend"]);
/** Hooks that keep state in React. Their callbacks run later. */
const react = /[\\/](@types[\\/])?react(-dom)?[\\/]/;

export function effectsOf(f: ts.Node, checker: ts.TypeChecker, seen = new Map<ts.Node, Found[]>()): Found[] {
  const old = seen.get(f);
  if (old) return old;
  const out: Found[] = [];
  seen.set(f, out); // A call to itself adds nothing new.
  const body = (f as ts.FunctionDeclaration).body;
  if (!body) return out;
  const sf = f.getSourceFile(), names = imported(sf);
  const say = (n: ts.Node, kind: Found["kind"], when: Found["when"], what: string) => { if (!out.some(x => x.kind === kind && x.when === when && x.what === what)) out.push({ kind, when, what, file: sf.fileName, line: lineOf(sf, n) }); };
  const target = (n: ts.Node): { d: ts.Declaration; name: string } | null => {
    let s = checker.getSymbolAtLocation(n);
    if (s && s.flags & ts.SymbolFlags.Alias) s = checker.getAliasedSymbol(s);
    const d = s?.valueDeclaration ?? s?.declarations?.[0];
    return s && d ? { d, name: s.name } : null;
  };
  const fnOf = (d: ts.Node): ts.Node | null => (ts.isFunctionDeclaration(d) || ts.isMethodDeclaration(d) || ts.isArrowFunction(d) || ts.isFunctionExpression(d) ? d : (ts.isVariableDeclaration(d) || ts.isPropertyAssignment(d)) && d.initializer && (ts.isArrowFunction(d.initializer) || ts.isFunctionExpression(d.initializer)) ? d.initializer : null);
  const own = (n: ts.Node) => { for (let p: ts.Node | undefined = n; p; p = p.parent) if (p === f) return true; return false; };
  const add = (g: ts.Node, at: ts.Node, when: "now" | "later") => { for (const x of effectsOf(g, checker, seen)) say(at, x.kind, when === "later" ? "later" : x.when, own(g) || x.what.includes(" in ") ? x.what : `${x.what} in ${functionName(g)}`); };

  const visit = (n: ts.Node, when: "now" | "later"): void => {
    if (ts.isTypeNode(n)) return;
    if (promiseCall(n, names) && !["once", "atMostOnce", "take", "lend", "useWidth"].includes(promiseCall(n, names)!.name)) return;
    if (ts.isFunctionLike(n) && n !== f) {
      // A named function counts where it is used, and any other one where it is handed over.
      if (ts.isFunctionDeclaration(n) || (ts.isVariableDeclaration(n.parent) && n.parent.initializer === n)) return;
      const p = n.parent, call = ts.isCallExpression(p) && p.arguments.includes(n as unknown as ts.Expression) ? p : null;
      const name = call ? (ts.isPropertyAccessExpression(call.expression) ? call.expression.name.text : call.expression.getText(sf)) : "";
      const run = call ? atOnce.has(name) : ts.isParenthesizedExpression(p) && ts.isCallExpression(p.parent);
      add(n, n, run ? when : "later");
      return;
    }
    if (ts.isNewExpression(n) && n.expression.getText(sf) === "Date" && !n.arguments?.length) say(n, "clock", when, "new Date()");
    if (ts.isIdentifier(n) && !(ts.isPropertyAccessExpression(n.parent) && n.parent.name === n) && !(ts.isPropertyAssignment(n.parent) && n.parent.name === n) && !(ts.isJsxAttribute(n.parent) && n.parent.name === n)) {
      const t = ts.isShorthandPropertyAssignment(n.parent) ? (() => { const s = checker.getShorthandAssignmentValueSymbol(n.parent); const d = s?.valueDeclaration; return s && d ? { d, name: s.name } : null; })() : target(n);
      if (t) {
        const lib = t.d.getSourceFile(), called = ts.isCallExpression(n.parent) && n.parent.expression === n, isValue = !ts.isPartOfTypeNode(n);
        const file = lib.fileName, page = /lib\.(dom|webworker)[\w.]*\.d\.ts$/.test(file);
        if (isValue && page && !ts.isParameter(t.d)) {
          const kind = globals[t.name];
          if (kind) say(n, kind, when, t.name); else if (!plain.has(t.name) && !ts.isPropertySignature(t.d)) say(n, "page", when, t.name);
        } else if (isValue && fnOf(t.d) && !ts.isBindingName(n.parent)) {
          const g = fnOf(t.d)!;
          if (!(g === f)) {
            const call = ts.isCallExpression(n.parent) && !called ? n.parent : null, name = call ? (ts.isPropertyAccessExpression(call.expression) ? call.expression.name.text : call.expression.getText(sf)) : "";
            if (!(ts.isVariableDeclaration(n.parent) && n.parent.name === n) && !(ts.isFunctionDeclaration(n.parent) && n.parent.name === n)) add(g, n, called || (call && atOnce.has(name)) ? when : "later");
          }
        } else if (isValue && called && file.endsWith(".d.ts") && !/lib\.[\w.]+\.d\.ts$/.test(file) && !react.test(file)) say(n, "unknown", when, `${n.text}, whose code can't be read`);
      }
    }
    if (ts.isPropertyAccessExpression(n)) {
      const whole = n.getText(sf);
      if (whole === "Math.random") say(n, "random", when, whole);
      if (whole === "Date.now") say(n, "clock", when, whole);
      const t = ts.isCallExpression(n.parent) && n.parent.expression === n ? target(n.name) : null;
      if (t && fnOf(t.d)) add(fnOf(t.d)!, n, when);
    }
    ts.forEachChild(n, k => visit(k, when));
  };
  ts.forEachChild(f, k => { if (k === body || ts.isParameter(k)) visit(k, "now"); });
  return out;
}

export function allowed(call: ts.CallExpression): { now: Set<string>; later: Set<string> } {
  const out = { now: new Set<string>(), later: new Set<string>() }, o = call.arguments[0];
  if (o && ts.isObjectLiteralExpression(o)) for (const p of o.properties) if (ts.isPropertyAssignment(p) && ts.isArrayLiteralExpression(p.initializer)) for (const e of p.initializer.elements) if (ts.isStringLiteral(e)) out[p.name.getText() as "now" | "later"]?.add(e.text);
  return out;
}
