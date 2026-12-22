// Rules that hold for every page, because browsers, React or the ARIA standard
// say so. Nobody has to write these as promises, and code with no promises is
// read too. They read the code and don't run it, so a finding is a likely bug.
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import ts from "ts-ast";
import { functionName, lineOf } from "./source.ts";
import type { Problem } from "./source.ts";

export interface Rule {
  id: string;
  /** What has to hold, in one sentence. */
  says: string;
  /** What a user sees when it doesn't. */
  bug: string;
  /** Where the rule comes from. */
  from: string;
  /** Only pages that a server draws first can break this. */
  server?: true;
}
export interface Finding extends Problem { rule: string }
export interface SetAside extends Finding { reason: string }
export interface RulesReport { findings: Finding[]; setAside: SetAside[]; files: number; server: boolean }

const react = "https://react.dev/reference/react", mdn = "https://developer.mozilla.org/en-US/docs/Web", aria = "https://www.w3.org/TR/wai-aria-1.2";
export const rules: readonly Rule[] = [
  { id: "cancel-only-cancelable", says: "Code calls `preventDefault` on a touch move only after asking whether it is `cancelable`.", bug: "The page scrolls anyway, and the console fills with errors.", from: `${mdn}/API/Event/cancelable` },
  { id: "passive-handler", says: "React's `onTouchStart`, `onTouchMove` and `onWheel` don't call `preventDefault`, since React listens in a way that ignores it.", bug: "Dragging something also scrolls the page behind it.", from: "https://github.com/facebook/react/issues/19651" },
  { id: "listener-removed", says: "`removeEventListener` gets the same function and the same `capture` that `addEventListener` got.", bug: "A closed panel still reacts to keys, once more for each time it was opened.", from: `${mdn}/API/EventTarget/removeEventListener` },
  { id: "drag-by-touch", says: "Something that captures the pointer to drag also sets `touch-action`.", bug: "On a phone, dragging a slider stops after the first move.", from: `${mdn}/CSS/touch-action` },
  { id: "radio-has-name", says: "A radio button has a `name`.", bug: "Arrow keys don't move between the choices, and two can be on at once.", from: "https://html.spec.whatwg.org/multipage/input.html#radio-button-state-(type=radio)" },
  { id: "button-has-type", says: "A plain `<button>` with a click handler says its `type`.", bug: "\"Show password\" sends the form.", from: "https://html.spec.whatwg.org/multipage/form-elements.html#attr-button-type" },
  { id: "id-used-once", says: "One id goes to one element.", bug: "Clicking a label focuses the wrong thing.", from: "https://html.spec.whatwg.org/multipage/dom.html#the-id-attribute" },
  { id: "role-has-state", says: "An element with a role such as `slider` or `switch` has the state that role needs.", bug: "A screen reader says \"switch\", and never whether it is on.", from: `${aria}/#requiredState` },
  { id: "disabled-is-announced", says: "A control marked `data-disabled` is also `disabled` or `aria-disabled`.", bug: "A greyed-out choice is read out as one you can pick.", from: `${aria}/#aria-disabled` },
  { id: "enter-while-composing", says: "A text box that acts on Enter first asks whether the person is still composing a word.", bug: "In Japanese or Chinese, picking a word sends the half-written message.", from: `${mdn}/API/KeyboardEvent/isComposing` },
  { id: "first-render-matches", says: "The first render reads nothing that differs between the server and the browser.", bug: "The page flickers or loses its state as it loads.", from: "https://react.dev/reference/react-dom/client/hydrateRoot#handling-different-client-and-server-content", server: true },
  { id: "updater-is-pure", says: "A function given to a state setter calls no `on…` handler, since React may run it twice.", bug: "One key press is reported twice.", from: `${react}/useState#my-initializer-or-updater-function-runs-twice` },
  { id: "effect-cleans-up", says: "An effect that adds a listener, an interval or an observer also takes it away.", bug: "The page gets slower each time a panel is opened.", from: `${react}/useEffect#my-effect-runs-twice-when-the-component-mounts` },
  { id: "effect-can-run-again", says: "An effect that flips a \"first time\" flag puts it back when it ends.", bug: "An animation plays again when a tab is shown again.", from: `${react}/StrictMode#fixing-bugs-found-by-re-running-effects-in-development` },
  { id: "late-reply", says: "An effect that waits for a reply checks that the reply is still wanted.", bug: "The answer to an old search replaces the new one.", from: `${react}/useEffect#fetching-data-with-effects` },
  { id: "input-not-changed", says: "A component doesn't sort, reverse or push to a list from its props or state.", bug: "Sorting one table reorders another.", from: "https://react.dev/learn/keeping-components-pure" },
  { id: "zero-is-shown", says: "`list.length && …` in markup is a comparison instead.", bug: "An empty list shows a lone 0.", from: "https://react.dev/learn/conditional-rendering#logical-and-operator-" },
  { id: "zero-is-a-value", says: "A number prop falls back with `??`, not `||`.", bug: "Setting a delay or a gap to 0 gives the default instead.", from: `${mdn}/JavaScript/Reference/Operators/Nullish_coalescing` },
  { id: "css-variable-exists", says: "A CSS variable used without a fallback is set somewhere in the project.", bug: "Dark mode shows light text on a light button.", from: `${mdn}/CSS/var` },
];
const byId = new Map(rules.map(r => [r.id, r]));

type Fn = ts.FunctionDeclaration | ts.FunctionExpression | ts.ArrowFunction | ts.MethodDeclaration;
const isFn = (n: ts.Node | undefined): n is Fn => !!n && (ts.isFunctionDeclaration(n) || ts.isFunctionExpression(n) || ts.isArrowFunction(n) || ts.isMethodDeclaration(n));
const bare = (e: ts.Node): ts.Node => (ts.isParenthesizedExpression(e) || ts.isAsExpression(e) || ts.isNonNullExpression(e) || ts.isSatisfiesExpression(e) ? bare(e.expression) : e);
/** `React.useEffect` and `useEffect` are the same. */
const called = (c: ts.CallExpression): string => { const e = bare(c.expression); return ts.isIdentifier(e) ? e.text : ts.isPropertyAccessExpression(e) ? e.name.text : ""; };
const effectHook = /^use(Isomorphic|Safe|Browser)?(Layout|Insertion)?Effect\w*$/;
const some = (n: ts.Node, test: (n: ts.Node) => boolean): boolean => test(n) || !!ts.forEachChild(n, c => some(c, test) || undefined);
const each = (n: ts.Node, go: (n: ts.Node) => void): void => { go(n); ts.forEachChild(n, c => each(c, go)); };
const says = (n: ts.Node, text: RegExp) => text.test(n.getText());

/** Every file, with what it imports from the others. Packages that aren't there stay unknown. */
export function reading(files: string[], unsaved: ReadonlyMap<string, string> = new Map()): ts.Program {
  const options: ts.CompilerOptions = { noLib: true, noEmit: true, allowJs: true, target: ts.ScriptTarget.ESNext, module: ts.ModuleKind.ESNext, moduleResolution: ts.ModuleResolutionKind.Bundler, jsx: ts.JsxEmit.Preserve, allowImportingTsExtensions: true, types: [], strict: true };
  const host = ts.createCompilerHost(options, true), exists = host.fileExists.bind(host);
  host.fileExists = f => !f.includes("node_modules") && exists(f);
  if (unsaved.size) { const read = host.readFile.bind(host), get = host.getSourceFile.bind(host); host.readFile = f => unsaved.get(f) ?? read(f); host.getSourceFile = (f, v) => { const t = unsaved.get(f); return t === undefined ? get(f, v) : ts.createSourceFile(f, t, v, true); }; }
  return ts.createProgram(files, options, host);
}

/** The attributes of one element, and whether a spread may add others. */
function attributes(el: ts.JsxOpeningLikeElement): { get(name: string): ts.JsxAttribute | undefined; spread: boolean } {
  const all = el.attributes.properties;
  return { get: name => all.find((a): a is ts.JsxAttribute => ts.isJsxAttribute(a) && a.name.getText() === name), spread: all.some(ts.isJsxSpreadAttribute) };
}
const valueOf = (a: ts.JsxAttribute | undefined): ts.Expression | undefined => (!a?.initializer ? undefined : ts.isJsxExpression(a.initializer) ? a.initializer.expression : (a.initializer as ts.Expression));
const tagOf = (el: ts.JsxOpeningLikeElement) => el.tagName.getText();
const elements = (n: ts.Node): ts.JsxOpeningLikeElement[] => { const out: ts.JsxOpeningLikeElement[] = []; each(n, x => { if (ts.isJsxOpeningElement(x) || ts.isJsxSelfClosingElement(x)) out.push(x); }); return out; };

function readFile(sf: ts.SourceFile, checker: ts.TypeChecker, server: boolean, touch: { set(file: string, text: string): boolean }): Finding[] {
  const out: Finding[] = [];
  const say = (rule: string, n: ts.Node, message: string) => { const line = lineOf(sf, n); if (!out.some(f => f.rule === rule && f.line === line)) out.push({ file: sf.fileName, line, rule, message }); };
  const declared = (n: ts.Node): ts.Declaration | undefined => {
    let s = ts.isIdentifier(n) && ts.isShorthandPropertyAssignment(n.parent) ? checker.getShorthandAssignmentValueSymbol(n.parent) : checker.getSymbolAtLocation(n);
    if (s && s.flags & ts.SymbolFlags.Alias) s = checker.getAliasedSymbol(s);
    return s?.valueDeclaration ?? s?.declarations?.[0];
  };
  /** The function behind an expression: written there, named, or wrapped in useCallback and the like. */
  const fnOf = (e: ts.Node | undefined, depth = 0): Fn | undefined => {
    if (!e || depth > 4) return undefined;
    const b = bare(e);
    if (isFn(b)) return b;
    if (ts.isCallExpression(b)) return /^(useCallback|useEvent|useEffectEvent|useCallbackRef|useStableCallback|useMemoizedFn|debounce|throttle)$/.test(called(b)) ? fnOf(b.arguments[0], depth + 1) : /^(composeEventHandlers|mergeHandlers|callAll|chain)$/.test(called(b)) ? fnOf(b.arguments.at(-1), depth + 1) : undefined;
    if (ts.isIdentifier(b)) { const d = declared(b); return isFn(d) ? d : d && ts.isVariableDeclaration(d) ? fnOf(d.initializer, depth + 1) : undefined; }
    if (ts.isPropertyAccessExpression(b)) { const d = declared(b.name); return isFn(d) ? d : d && (ts.isPropertyDeclaration(d) || ts.isPropertyAssignment(d)) ? fnOf(d.initializer, depth + 1) : undefined; }
    return undefined;
  };
  const around = (n: ts.Node): Fn | undefined => { for (let p = n.parent; p; p = p.parent) if (isFn(p)) return p; return undefined; };
  const nameOf = (f: Fn): string => { const own = functionName(f); if (own !== "(anonymous)") return own; for (let p: ts.Node = f.parent; ts.isCallExpression(p) || ts.isVariableDeclaration(p) || ts.isAsExpression(p); p = p.parent) if (ts.isVariableDeclaration(p)) return p.name.getText(sf); return own; };
  const isComponent = (f: Fn) => /^(use)?[A-Z]/.test(nameOf(f)) && some(f, x => ts.isJsxOpeningElement(x) || ts.isJsxSelfClosingElement(x) || ts.isJsxFragment(x) || (ts.isCallExpression(x) && /^use[A-Z]/.test(called(x))));
  const components: Fn[] = [];
  each(sf, n => { if (isFn(n) && isComponent(n)) components.push(n); });

  // Browser events
  const cantStop = (f: Fn): ts.CallExpression[] => { const p = f.parameters[0]?.name, found: ts.CallExpression[] = []; if (p && ts.isIdentifier(p) && f.body && !says(f, /\bcancelable\b/)) each(f.body, x => { if (ts.isCallExpression(x) && ts.isPropertyAccessExpression(x.expression) && x.expression.name.text === "preventDefault" && x.expression.expression.getText() === p.text) found.push(x); }); return found; };
  /** A native touch event that may be a move. The first touch can always be stopped. */
  const stops = (c: ts.CallExpression): boolean => {
    const f = around(c), t = f?.parameters[0]?.type?.getText() ?? "";
    return !!f && /\bTouchEvent\b/.test(t) && !/\bReact\./.test(t) && !importsFromReact(t) && !/touch(start|end|cancel)|(start|down|end)$/i.test(nameOf(f));
  };
  const fromReact = new Set(sf.statements.flatMap(s => (ts.isImportDeclaration(s) && ts.isStringLiteral(s.moduleSpecifier) && s.moduleSpecifier.text === "react" && s.importClause?.namedBindings && ts.isNamedImports(s.importClause.namedBindings) ? s.importClause.namedBindings.elements.map(e => e.name.text) : [])));
  const importsFromReact = (t: string) => [...fromReact].some(n => new RegExp(`\\b${n}\\b`).test(t));
  const inMarkup = new Set<Fn>();
  for (const el of elements(sf)) for (const a of el.attributes.properties) if (ts.isJsxAttribute(a) && /^on(TouchStart|TouchMove|Wheel)$/.test(a.name.getText()) && /^[a-z]/.test(tagOf(el))) {
    const f = fnOf(valueOf(a));
    if (!f) continue;
    inMarkup.add(f);
    for (const c of cantStop(f)) say("passive-handler", c, `preventDefault does nothing in ${a.name.getText()}. Add the listener in an effect, with { passive: false }`);
  }
  each(sf, n => {
    if (!ts.isCallExpression(n)) return;
    if (called(n) === "addEventListener" && n.arguments[0] && ts.isStringLiteralLike(n.arguments[0]) && n.arguments[0].text === "touchmove") {
      const f = fnOf(n.arguments[1]);
      if (f) for (const c of cantStop(f)) say("cancel-only-cancelable", c, "a touch move that is already scrolling the page can't be stopped. Ask event.cancelable first");
    }
    if (ts.isPropertyAccessExpression(n.expression) && n.expression.name.text === "preventDefault") {
      const f = around(n);
      if (f && !inMarkup.has(f) && stops(n) && cantStop(f).includes(n)) say("cancel-only-cancelable", n, "a touch move that is already scrolling the page can't be stopped. Ask event.cancelable first");
    }
  });
  const listeners: { add: boolean; type: string; fn: string; capture: string; n: ts.CallExpression }[] = [];
  each(sf, n => {
    if (!ts.isCallExpression(n) || !/^(add|remove)EventListener$/.test(called(n)) || n.arguments.length < 2) return;
    const [type, fn, o] = n.arguments, add = called(n) === "addEventListener", b = bare(fn!);
    if (!add && (ts.isArrowFunction(b) || ts.isFunctionExpression(b) || (ts.isCallExpression(b) && called(b) === "bind"))) say("listener-removed", n, "this function was made just now, so it isn't the one that was added, and nothing is removed");
    const text = o?.getText(sf) ?? "false", capture = !o ? "false" : o.kind === ts.SyntaxKind.TrueKeyword ? "true" : o.kind === ts.SyntaxKind.FalseKeyword ? "false" : ts.isObjectLiteralExpression(o) ? (/\bcapture\s*:\s*true\b/.test(text) ? "true" : /\bcapture\b/.test(text) || o.properties.some(ts.isSpreadAssignment) ? "?" : "false") : "?";
    listeners.push({ add, type: type!.getText(sf), fn: fn!.getText(sf), capture, n });
  });
  for (const r of listeners.filter(l => !l.add)) {
    const same = listeners.filter(a => a.add && a.type === r.type && a.fn === r.fn && target(a.n) === target(r.n));
    if (same.length && r.capture !== "?" && same.every(a => a.capture !== "?" && a.capture !== r.capture)) say("listener-removed", r.n, `it was added with capture ${same[0]!.capture} and is removed with ${r.capture}, so it stays`);
  }
  if (some(sf, n => ts.isCallExpression(n) && called(n) === "setPointerCapture") && !says(sf, /touch-?action/i)) each(sf, n => {
    if (ts.isCallExpression(n) && called(n) === "setPointerCapture" && some(sf, x => ts.isJsxAttribute(x) && /^onPointerMove/.test(x.name.getText()))) { if (!touch.set(sf.fileName, sf.text)) say("drag-by-touch", n, "nothing sets touch-action for it, so a touch browser takes the drag as scrolling"); }
  });

  // Markup
  const mayBe = (e: ts.Expression | undefined, word: string, depth = 0): boolean => {
    if (!e || depth > 3) return false;
    const b = bare(e);
    if (ts.isStringLiteralLike(b)) return b.text === word;
    if (ts.isConditionalExpression(b)) return mayBe(b.whenTrue, word, depth + 1) || mayBe(b.whenFalse, word, depth + 1);
    if (ts.isIdentifier(b)) { const d = declared(b); return !!d && ts.isVariableDeclaration(d) && mayBe(d.initializer, word, depth + 1); }
    return false;
  };
  const needs: Record<string, string[]> = { checkbox: ["aria-checked"], switch: ["aria-checked"], radio: ["aria-checked"], menuitemcheckbox: ["aria-checked"], menuitemradio: ["aria-checked"], slider: ["aria-valuenow"], scrollbar: ["aria-valuenow"], combobox: ["aria-expanded"] };
  for (const el of elements(sf)) {
    const a = attributes(el), tag = tagOf(el), role = valueOf(a.get("role"));
    if (tag === "input" && mayBe(valueOf(a.get("type")), "radio") && !a.get("name") && !a.spread) say("radio-has-name", el, "this radio button has no name, so the browser doesn't know which others it belongs with");
    if (tag === "button" && a.get("onClick") && !a.get("type") && !a.spread) {
      // Only where a form can be around it: in the same markup, or in a component that puts anything in its button.
      const inForm = (n: ts.Node): boolean => !ts.isSourceFile(n) && ((ts.isJsxElement(n) && /form/i.test(n.openingElement.tagName.getText())) || inForm(n.parent));
      if (inForm(el) || (ts.isJsxElement(el.parent) && el.parent.children.some(c => ts.isJsxExpression(c) && /\bchildren\b/.test(c.getText())))) say("button-has-type", el, "a button with no type sends the form it is in");
    }
    if (/^[a-z]/.test(tag) && role && ts.isStringLiteralLike(role) && !a.spread && tag !== "input") for (const need of needs[role.text] ?? []) if (!a.get(need)) say("role-has-state", el, `role "${role.text}" needs ${need}`);
    if (/^[a-z]/.test(tag) && a.get("data-disabled") && !a.get("disabled") && !a.get("aria-disabled") && !a.spread && (role || a.get("tabIndex") || a.get("onClick") || /^(button|input|select|textarea|a)$/.test(tag))) say("disabled-is-announced", el, "it looks disabled, and a screen reader isn't told");
    if (/^(input|textarea)$/.test(tag)) {
      const f = fnOf(valueOf(a.get("onKeyDown"))), type = valueOf(a.get("type"));
      if (f && says(f, /["'`]Enter["'`]/) && !says(f, /compos|\b229\b/i) && !says(sf, /onComposition/) && !(type && ts.isStringLiteralLike(type) && /^(checkbox|radio|number|range|file|button|submit|color|date|time)$/.test(type.text))) say("enter-while-composing", el, "Enter also picks a word in Japanese, Chinese or Korean. Ask event.nativeEvent.isComposing first");
    }
  }
  each(sf, n => {
    if (!ts.isJsxExpression(n) || !n.expression || ts.isJsxAttribute(n.parent)) return;
    const b = bare(n.expression);
    if (!ts.isBinaryExpression(b) || b.operatorToken.kind !== ts.SyntaxKind.AmpersandAmpersandToken) return;
    let l = bare(b.left);
    while (ts.isBinaryExpression(l) && l.operatorToken.kind === ts.SyntaxKind.AmpersandAmpersandToken) l = bare(l.right);
    if (ts.isPropertyAccessExpression(l) && l.name.text === "length") say("zero-is-shown", b, `when ${l.getText(sf).slice(0, 40)} is 0, the page shows "0". Write ${l.getText(sf).slice(0, 40)} > 0`);
  });

  // Ids
  const branch = (n: ts.Node, f: ts.Node): ts.Node[] => { const out: ts.Node[] = []; for (let c = n, p = n.parent; p && c !== f; c = p, p = p.parent) if (ts.isConditionalExpression(p) || ts.isIfStatement(p) || ts.isReturnStatement(p) || (ts.isBinaryExpression(p) && p.right === c)) out.push(p); return out; };
  for (const f of components) {
    const ids = new Map<string, ts.JsxAttribute[]>();
    for (const el of elements(f)) { const id = attributes(el).get("id"), e = valueOf(id); if (id && e && around(el) === f && /^[a-z]/.test(tagOf(el))) { const k = e.getText(sf); ids.set(k, [...(ids.get(k) ?? []), id]); } }
    for (const [k, all] of ids) for (const one of all.slice(1)) if (!branch(one, f).some(x => !ts.isReturnStatement(x)) && !branch(all[0]!, f).some(x => !ts.isReturnStatement(x)) && branch(one, f)[0] === branch(all[0]!, f)[0]) say("id-used-once", one, `${k} is already the id of the element on line ${lineOf(sf, all[0]!)}`);
  }
  // An id that several components read from one context, and that more than one of them gives to its element.
  const shared = new Map<string, ts.JsxAttribute[]>();
  for (const el of elements(sf)) {
    const id = attributes(el).get("id"), e = valueOf(id);
    if (!id || !e) continue;
    each(e, x => {
      const d = ts.isIdentifier(x) ? declared(x) : undefined;
      if (!d || !ts.isBindingElement(d) || !ts.isVariableDeclaration(d.parent.parent)) return;
      const from = d.parent.parent.initializer && bare(d.parent.parent.initializer);
      if (!from || !ts.isCallExpression(from) || !/^use\w*Context$/.test(called(from))) return;
      const k = `${called(from) === "useContext" ? from.arguments[0]?.getText(sf) : called(from)}.${(d.propertyName ?? d.name).getText(sf)}`;
      const list = shared.get(k) ?? [];
      if (!list.some(o => around(o) === around(id))) shared.set(k, [...list, id]);
    });
  }
  for (const [k, all] of shared) for (const one of all.slice(1)) say("id-used-once", one, `${k.split(".").at(-1)} is also the id of the element on line ${lineOf(sf, all[0]!)}`);

  // React over time
  const isSetter = (c: ts.CallExpression) => /^set[A-Z]\w*$/.test(called(c)) && !/^set(Timeout|Interval|Attribute|Item|PointerCapture|State)$/.test(called(c));
  each(sf, n => {
    if (!ts.isCallExpression(n) || !(isSetter(n) || (called(n) === "setState" && isFn(bare(n.arguments[0] ?? n))))) return;
    const f = n.arguments[0] && isFn(bare(n.arguments[0])) ? (bare(n.arguments[0]) as Fn) : undefined;
    if (!f?.body || !around(n)) return;
    const visit = (x: ts.Node): void => {
      if (isFn(x)) return;
      if (ts.isCallExpression(x)) {
        const e = bare(x.expression), name = ts.isIdentifier(e) ? e.text : ts.isPropertyAccessExpression(e) ? e.name.text : "";
        if (/^on[A-Z]\w*$/.test(name)) say("updater-is-pure", x, `${called(n)} may run this function twice, and then ${name} is called twice. Call it outside`);
      }
      ts.forEachChild(x, visit);
    };
    visit(f.body);
  });
  /** What an effect hands back to be run when it ends. */
  const cleanup = (f: Fn): { fn: Fn | undefined; unknown: boolean; none: boolean } => {
    if (!f.body) return { fn: undefined, unknown: true, none: false };
    if (!ts.isBlock(f.body)) return { fn: undefined, unknown: ts.isCallExpression(bare(f.body)) || ts.isIdentifier(bare(f.body)), none: false };
    let fn: Fn | undefined, unknown = false, none = true;
    const visit = (x: ts.Node): void => { if (isFn(x)) return; if (ts.isReturnStatement(x) && x.expression) { none = false; const g = fnOf(x.expression); if (g) fn = g; else if (!/^(undefined|null|void 0)$/.test(x.expression.getText())) unknown = true; else none = true; } ts.forEachChild(x, visit); };
    visit(f.body);
    return { fn, unknown, none };
  };
  each(sf, n => {
    if (!ts.isCallExpression(n) || !effectHook.test(called(n))) return;
    const f = fnOf(n.arguments[0]), deps = n.arguments[1] && ts.isArrayLiteralExpression(n.arguments[1]) ? n.arguments[1].elements : null;
    if (!f?.body) return;
    const end = cleanup(f), text = f.getText(sf);
    if (!end.unknown) {
      const direct = (test: (c: ts.CallExpression | ts.NewExpression) => boolean) => { let hit: ts.Node | undefined; const visit = (x: ts.Node): void => { if (hit || (isFn(x) && x !== f)) return; if ((ts.isCallExpression(x) || ts.isNewExpression(x)) && test(x)) { hit = x; return; } ts.forEachChild(x, visit); }; visit(f); return hit; };
      const listens = direct(c => ts.isCallExpression(c) && called(c) === "addEventListener" && !/\bonce\s*:\s*true|\bsignal\b/.test(c.arguments[2]?.getText() ?? "") && !madeHere(c, f));
      if (listens && !/removeEventListener/.test(text) && !(end.fn && says(end.fn, /removeEventListener|abort\(/))) say("effect-cleans-up", listens, "this listener is added again each time the effect runs, and never removed");
      const ticks = direct(c => ts.isCallExpression(c) && called(c) === "setInterval");
      if (ticks && !/clearInterval/.test(text) && !(end.fn && says(end.fn, /clearInterval/))) say("effect-cleans-up", ticks, "this interval keeps running after the component is gone");
      const watches = direct(c => ts.isNewExpression(c) && /^(Resize|Intersection|Mutation|Performance)Observer$/.test(c.expression.getText()));
      if (watches && !/disconnect|unobserve/.test(text) && !(end.fn && says(end.fn, /disconnect|unobserve/))) say("effect-cleans-up", watches, "this observer keeps watching after the component is gone");
      // A flag that starts one way, is flipped here, and isn't put back.
      each(f.body, x => {
        if (!ts.isBinaryExpression(x) || x.operatorToken.kind !== ts.SyntaxKind.EqualsToken || !ts.isPropertyAccessExpression(x.left) || x.left.name.text !== "current" || !/^(true|false)$/.test(x.right.getText())) return;
        const d = declared(x.left.expression), i = d && ts.isVariableDeclaration(d) && d.initializer ? bare(d.initializer) : undefined;
        const first = i && ts.isCallExpression(i) && called(i) === "useRef" ? i.arguments[0]?.getText() : undefined, flag = x.left.expression.getText();
        if (first === undefined || first === x.right.getText() || !/first|initial|mount|prevent|skip|once|started/i.test(flag)) return;
        const back = new RegExp(`\\b${flag}\\.current\\s*=(?!=|\\s*${x.right.getText()}\\b)`), owner = around(n);
        if (end.fn && (end.fn === around(x) || some(end.fn, y => y === x))) return;
        if (owner && !back.test(owner.getText()) && deps?.length === 0 && !onlyOnce(f, flag, x.right.getText())) say("effect-can-run-again", x, `${flag} stays ${x.right.getText()} after the effect ends, so a second start isn't treated as a first`);
      });
    }
    if (deps?.length && !/ignore|cancel|abort|active|mounted|alive|stale|latest|current|signal|disposed|unmount|requestId|isLast/i.test(text)) {
      let waited: ts.Node | undefined;
      // What is asked for has to depend on something that changes, or an old answer is as good as a new one.
      const names = deps.map(d => leftmost(d).getText(sf)), asks = (c: ts.CallExpression): boolean => {
        for (let p: ts.Node = c; p !== f && p; p = p.parent) if (ts.isCallExpression(p) && ts.isPropertyAccessExpression(p.expression) && p.expression.name.text === "then" && some(p.expression.expression, y => ts.isIdentifier(y) && names.includes(y.text))) return true;
        return false;
      };
      each(f.body, x => {
        // `search(text).then(setResults)` hands the answer straight on.
        if (!waited && ts.isCallExpression(x) && called(x) === "then" && x.arguments[0] && ts.isIdentifier(bare(x.arguments[0])) && /^set[A-Z]/.test(bare(x.arguments[0]).getText(sf)) && asks(x)) waited = x.arguments[0];
        if (waited || !ts.isCallExpression(x) || !isSetter(x) || /^(true|false|null|undefined)?$/.test(x.arguments[0]?.getText(sf) ?? "")) return;
        for (let p: ts.Node = x.parent, c: ts.Node = x; p && c !== f; c = p, p = p.parent) {
          if (ts.isCatchClause(p) || (ts.isTryStatement(p) && p.finallyBlock === c)) return;
          if (isFn(c) && ts.isCallExpression(p) && called(p) === "then" && p.arguments[0] === c) waited = x;
          if (isFn(c) && c.modifiers?.some(m => m.kind === ts.SyntaxKind.AsyncKeyword) && some(c, y => ts.isAwaitExpression(y) && y.getEnd() <= x.getEnd())) waited = x;
          if (waited) return;
        }
      });
      if (waited) say("late-reply", waited, `if ${deps.map(d => d.getText(sf)).join(", ").slice(0, 60)} changed while this waited, an old answer lands on the new page`);
    }
  });

  // Lists and numbers from props or state
  for (const f of components) {
    const p = f.parameters[0]?.name;
    const given = (e: ts.Node): boolean => {
      const b = bare(e);
      if (ts.isPropertyAccessExpression(b) && b.expression.getText() === "props" && p?.getText() === "props") return true;
      if (!ts.isIdentifier(b)) return false;
      const d = declared(b);
      if (!d || !ts.isBindingElement(d) || d.dotDotDotToken) return false;
      const holder = d.parent.parent;
      if (ts.isParameter(holder)) return holder.parent === f;
      const i = ts.isVariableDeclaration(holder) && holder.initializer ? bare(holder.initializer) : undefined;
      if (!i) return false;
      if (ts.isIdentifier(i) && i.text === "props") return ts.isObjectBindingPattern(d.parent);
      return ts.isCallExpression(i) && /^use(State|Reducer)$/.test(called(i)) && ts.isArrayBindingPattern(d.parent) && d.parent.elements[0] === d;
    };
    if (f.body) each(f.body, x => {
      if (ts.isCallExpression(x) && ts.isPropertyAccessExpression(x.expression) && /^(sort|reverse|splice|push|pop|shift|unshift|copyWithin)$/.test(x.expression.name.text) && given(x.expression.expression) && !replaced(x.expression.expression, f.body!) && !routerLike(x.expression.expression)) say("input-not-changed", x, `${x.expression.name.text} changes ${x.expression.expression.getText(sf)} itself, which others share. Copy it first`);
      if (ts.isBinaryExpression(x) && x.operatorToken.kind === ts.SyntaxKind.BarBarToken && ts.isNumericLiteral(x.right) && Number(x.right.text) !== 0 && given(x.left)) {
        const t = checker.getTypeAtLocation(x.left), parts = t.isUnion() ? t.types : [t];
        if (parts.some(q => q.flags & ts.TypeFlags.Number)) say("zero-is-a-value", x, `when ${x.left.getText(sf)} is 0, this gives ${x.right.text}. Write ?? instead of ||`);
      }
    });
  }

  // The first render
  if (server) {
    const seen = new Set<Fn>();
    const tells = /\b(is_?ssr|isServer|mounted|hydrated|isClient|isBrowser|hasMounted|isMounted|isHydrated|ready|open|isOpen|visible|present|dragging|isDragging)\b/i;
    const look = (x: ts.Node, report: (n: ts.Node, what: string) => void): void => {
      if (ts.isTypeNode(x)) return;
      if (isFn(x)) {
        const p = x.parent, c = ts.isCallExpression(p) && p.arguments.includes(x as unknown as ts.Expression) ? called(p) : "";
        if (!/^(useMemo|useState|map|filter|reduce|find|some|every|forEach|flatMap)$/.test(c) && !(ts.isParenthesizedExpression(p) && ts.isCallExpression(p.parent))) return;
      }
      if (ts.isCallExpression(x)) {
        const name = called(x);
        if (effectHook.test(name) || /^(useCallback|useRef|useEvent|useImperativeHandle|useSyncExternalStore|createPortal|useEffectEvent)$/.test(name)) return;
        const g = fnOf(x.expression);
        if (g && !seen.has(g) && !isComponent(g)) { seen.add(g); if (g.body) look(g.body, (_n, what) => report(x, `${what} in ${name}`)); }
      }
      if ((ts.isIfStatement(x) || ts.isConditionalExpression(x)) && tells.test((ts.isIfStatement(x) ? x.expression : x.condition).getText())) return;
      if (ts.isBinaryExpression(x) && x.operatorToken.kind === ts.SyntaxKind.AmpersandAmpersandToken && tells.test(x.left.getText())) return;
      if (ts.isTypeOfExpression(x)) return;
      const text = ts.isPropertyAccessExpression(x) || ts.isElementAccessExpression(x) || ts.isCallExpression(x) || ts.isNewExpression(x) ? x.getText() : "";
      const what = /^Math\.random\(\)/.test(text) ? "Math.random" : /^Date\.now\(\)/.test(text) ? "Date.now" : /^new Date\(\)/.test(text) ? "new Date()" : /^(window\.|globalThis\.)?(navigator|localStorage|sessionStorage|location|matchMedia)\b[.([]/.test(text) || /^window\.(inner|outer|scroll|page|device|screen)/.test(text) || /^document\.(cookie|referrer|title|body\.|documentElement\.)/.test(text) ? text.split(/[([\n]/)[0]! : "";
      const root = what && ts.isIdentifier(leftmost(x)) ? declared(leftmost(x)) : undefined;
      if (what && !(root && !root.getSourceFile().isDeclarationFile)) { report(x, what); return; }
      ts.forEachChild(x, c => look(c, report));
    };
    for (const f of components) if (f.body && !around(f)) look(f.body, (n, what) => drawn(n, what) && say("first-render-matches", n, `the first render reads ${what}, and a server gives another answer. Read it in an effect`));
    each(sf, n => {
      if (ts.isClassDeclaration(n) && n.heritageClauses?.some(h => /\bComponent\b/.test(h.getText()))) for (const m of n.members) if (ts.isPropertyDeclaration(m) && m.initializer && !isFn(bare(m.initializer))) look(m.initializer, (x, what) => say("first-render-matches", x, `the first render reads ${what}, and a server gives another answer. Read it once the component is mounted`));
    });
  }
  return out;

  function target(c: ts.CallExpression): string { return ts.isPropertyAccessExpression(c.expression) ? c.expression.expression.getText(sf).replace(/[?!]/g, "") : ""; }
  /** A listener on something the effect made itself goes away with it. */
  function madeHere(c: ts.CallExpression, f: Fn): boolean {
    if (!ts.isPropertyAccessExpression(c.expression)) return false;
    const d = declared(leftmost(c.expression.expression)), i = d && ts.isVariableDeclaration(d) && d.initializer ? bare(d.initializer) : undefined;
    return !!i && d!.pos > f.pos && d!.end < f.end && (ts.isNewExpression(i) || (ts.isCallExpression(i) && /^(createElement|matchMedia)$/.test(called(i)) && called(i) !== "matchMedia"));
  }
  /** `if (done.current) return` means it to run once, however often it starts. */
  function onlyOnce(f: Fn, flag: string, set: string): boolean {
    const inside = (y: ts.Node): boolean => y !== f && ((ts.isIfStatement(y) && y.expression.getText(sf).replace(/\s/g, "").split("&&").includes(set === "true" ? `!${flag}.current` : `${flag}.current`) && !y.elseStatement) || (!!y.parent && inside(y.parent)));
    if (some(f, y => ts.isBinaryExpression(y) && y.left.getText(sf) === `${flag}.current` && y.right.getText(sf) === set && inside(y))) return true;
    return some(f, y => ts.isIfStatement(y) && y.expression.getText(sf).replace(/\s/g, "").split("||").includes(set === "true" ? `${flag}.current` : `!${flag}.current`) && /^\{?\s*return\s*;?\s*\}?$/.test(y.thenStatement.getText(sf)));
  }
  /** A date matters once it is drawn. A year is the same on both sides, but for one night. */
  function drawn(n: ts.Node, what: string): boolean {
    if (!/Date/.test(what)) return true;
    if (/^\s*\.getFullYear\(/.test(sf.text.slice(n.end)) || /\.getFullYear\(\)$/.test(n.getText(sf))) return false;
    for (let p = n.parent; p && !ts.isSourceFile(p); p = p.parent) {
      if (!ts.isJsxExpression(p)) continue;
      return !ts.isJsxAttribute(p.parent) || /^[a-z]/.test(tagOf(p.parent.parent.parent));
    }
    return false;
  }
  /** `list = list.filter(…)` gives the name a list of its own. */
  function replaced(e: ts.Node, body: ts.Node): boolean {
    const name = bare(e).getText(sf);
    return some(body, y => ts.isBinaryExpression(y) && y.operatorToken.kind === ts.SyntaxKind.EqualsToken && y.left.getText(sf) === name && y.pos < e.pos);
  }
  function routerLike(e: ts.Node): boolean { return /^(router|history|navigation|navigate|stack)$/i.test(bare(e).getText(sf)); }
}
const leftmost = (n: ts.Node): ts.Node => { const b = bare(n); return ts.isPropertyAccessExpression(b) || ts.isElementAccessExpression(b) || ts.isCallExpression(b) || ts.isNewExpression(b) ? leftmost(b.expression) : b; };

/** CSS variables that styles use, with no fallback, and that nothing in the project sets. */
function variables(files: { file: string; text: string }[], everything: string): Finding[] {
  const out: Finding[] = [];
  // Packages set variables of their own, and Tailwind sets its theme.
  const packages = new Set([...everything.matchAll(/(?:from|import|require\()\s*["']([@\w][^"']*)["']/g)].flatMap(m => m[1]!.split(/[@/-]/)).filter(Boolean)), tailwind = /@import\s+["']tailwindcss|@tailwind\b/.test(everything);
  const elsewhere = (name: string) => packages.has(name.slice(2).split("-")[0]!) || (tailwind && /^--(tw|breakpoint|container|spacing|color|text|font|leading|tracking|radius|shadow|inset-shadow|drop-shadow|blur|perspective|aspect|ease|animate|default)(-|$)/.test(name));
  for (const { file, text } of files) {
    const plain = text.replace(/\/\*[\s\S]*?\*\//g, s => s.replace(/[^\n]/g, " "));
    for (const m of plain.matchAll(/var\(\s*(--[\w-]+)\s*\)/g)) {
      const name = m[1]!, line = plain.slice(0, m.index).split("\n").length;
      // Set in any stylesheet, or written in any script, whole or built from its start.
      if (new RegExp(`${name}\\s*:|["'\`]${name}["'\`]|\\[\\s*["'\`]?${name}`).test(everything) || prefixes(everything).some(p => name.startsWith(p)) || elsewhere(name)) continue;
      if (!out.some(f => f.file === file && f.line === line)) out.push({ file, line, rule: "css-variable-exists", message: `nothing sets ${name}, so this has no value` });
    }
  }
  return out;
}
let lastText = "", lastPrefixes: string[] = [];
function prefixes(text: string): string[] {
  if (text !== lastText) { lastText = text; lastPrefixes = [...new Set([...text.matchAll(/["'`](--[\w-]*)\$\{|["'](--[\w-]+-)["']\s*\+|(--[\w-]*)#\{/g)].map(m => (m[1] ?? m[2] ?? m[3])!))].filter(p => p !== "--"); }
  return lastPrefixes;
}

const drawsFirst = /\bhydrateRoot\s*\(|renderToPipeable|renderToReadable|HydratedRouter|^\s*["']use client["'];?\s*$|\bHydrat(ed|ion)Boundary|getServerSideProps|from ["']next\//m;
/** The folder of the package that a folder is in. */
function homes(): (dir: string) => string {
  const known = new Map<string, string>(), home = (dir: string): string => {
    let h = known.get(dir);
    if (h === undefined) known.set(dir, h = existsSync(join(dir, "package.json")) || dirname(dir) === dir ? dir : home(dirname(dir)));
    return h;
  };
  return home;
}
/** Whether a server draws the first page can differ between the apps of one project. A package that starts no app goes by the whole project. */
function byPackage(texts: Map<string, string>, told: boolean | undefined, whole: boolean): (file: string) => boolean {
  if (told !== undefined || !whole) return () => told ?? false;
  const home = homes();
  const seen = new Map<string, { server: boolean; app: boolean }>();
  for (const [f, t] of texts) { const h = home(dirname(f)), s = seen.get(h) ?? { server: false, app: false }; s.server ||= drawsFirst.test(t); s.app ||= /\bcreateRoot\s*\(/.test(t); seen.set(h, s); }
  return f => { const s = seen.get(home(dirname(f)))!; return s.server || !s.app; };
}
/** Whether a stylesheet sets `touch-action` for a class that a file uses, or for the whole page. */
function touches(styles: { file: string; text: string }[]): { set(file: string, text: string): boolean } {
  const names = new Set<string>(), pages = new Set<string>(), home = homes();
  for (const s of styles) for (const m of s.text.matchAll(/([^{}]*)\{[^{}]*\btouch-action\s*:(?!\s*(?:auto|manipulation))/g)) {
    if (/(^|[\s,])(:root|html|body|\*)\s*(,|$)/.test(m[1]!)) pages.add(home(dirname(s.file)));
    for (const c of m[1]!.matchAll(/\.([\w-]+)/g)) names.add(c[1]!);
  }
  return { set: (file, text) => pages.has(home(dirname(file))) || [...text.matchAll(/[\w-]{3,}/g)].some(m => names.has(m[0])) };
}
const ignore = /antt-ignore\s+([\w-]+)\s*:\s*(\S[^*\n]*)/;
export interface RuleOptions { server?: boolean; only?: readonly string[]; off?: readonly string[];
  /** Text that an editor holds and the disk doesn't have yet, by file. */
  unsaved?: ReadonlyMap<string, string> }
/** Reads files against every built-in rule. `// antt-ignore <rule>: <reason>` on the line above sets one aside, and the report lists it. */
export function checkRules(files: string[], options: RuleOptions = {}): RulesReport {
  const code = files.filter(f => /\.[cm]?[jt]sx?$/.test(f) && !/\.d\.[cm]?ts$/.test(f)), styles = files.filter(f => /\.(css|scss|less)$/.test(f)).map(file => ({ file, text: options.unsaved?.get(file) ?? readFileSync(file, "utf8") }));
  const prog = reading(code, options.unsaved), checker = prog.getTypeChecker(), texts = new Map<string, string>(styles.map(s => [s.file, s.text]));
  const sources = code.map(f => prog.getSourceFile(f)).filter(s => s !== undefined);
  for (const s of sources) texts.set(s.fileName, s.text);
  const all = [...texts.values()].join("\n"), server = options.server ?? drawsFirst.test(all), drawing = byPackage(texts, options.server, server), touch = touches(styles);
  const found = [...sources.flatMap(s => readFile(s, checker, drawing(s.fileName), touch)), ...variables(styles, all)].filter(f => (!options.only || options.only.includes(f.rule)) && !options.off?.includes(f.rule));
  const report: RulesReport = { findings: [], setAside: [], files: sources.length + styles.length, server };
  for (const f of found.sort((a, b) => a.file.localeCompare(b.file) || a.line - b.line)) {
    const lines = texts.get(f.file)!.split("\n"), m = [lines[f.line - 1], lines[f.line - 2]].map(l => ignore.exec(l ?? "")).find(m => m?.[1] === f.rule);
    if (m) report.setAside.push({ ...f, reason: m[2]!.trim() }); else report.findings.push(f);
  }
  return report;
}
export const ruleNamed = (id: string): Rule | undefined => byId.get(id);
