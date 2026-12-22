// Runs TypeScript on unknown values. Every step mirrors what JavaScript does, or
// gives up with a reason. `test/functions.test.ts` compares it with real runs.
import ts from "ts-ast";
import { enclosing, imported, isAsync, promiseCall } from "anttscript-checker";
import { and, bool, cant, F, identical, implies, inside, ite, join, less, minus, most, nil, not, num, or, pick, plus, same, str, T, times, truthy, undef, alts, whole } from "./terms.ts";
import type { Env, Fn, Id, Sym, Term } from "./terms.ts";

export interface Goal { what: string; given: Term[]; goal: Term }
export interface State { env: Env; pc: Term[] }
export type Result = { kind: "next" | "break" | "continue"; st: State } | { kind: "return"; st: State; v: Sym } | { kind: "throw"; st: State };
const MAX_PATHS = 200, MAX_DEPTH = 12, SAFE = whole(Number.MAX_SAFE_INTEGER), LONGEST = whole(2 ** 32 - 1);

export class Machine {
  readonly checker: ts.TypeChecker;
  readonly declared = new Map<string, string>();
  readonly axioms = new Set<Term>();
  readonly goals: Goal[] = [];
  /** Set while a list's items are worked out again. Their goals were noted the first time. */
  private quiet = 0; private inList = 0; private depth = 0; private n = 0;
  private readonly literals = new Map<string, string>();
  private readonly names = new Map<ts.SourceFile, Map<string, string>>();
  exact = false; total = false; mayThrow: Term = F; lets = new Set<ts.Symbol>();
  readonly assumed = new Set<string>();
  /** Filled by the promises that a function states about itself. */
  onEnsures: ((rules: Sym, st: State) => void) | null = null;

  constructor(checker: ts.TypeChecker) { this.checker = checker; this.literal(""); }

  declare(name: string, args: string[], sort: string): void { this.declared.set(name, `(declare-fun ${name} (${args.join(" ")}) ${sort})`); }
  fresh(sort: string, hint = "x"): Term { const name = `${hint}_${this.n++}`; this.declare(name, [], sort); return name; }
  literal(text: string): Term {
    let t = this.literals.get(text);
    if (t === undefined) { t = text === "" ? "lit_" : `lit_${this.literals.size}`; this.literals.set(text, t); this.declare(t, [], "Str"); }
    return t;
  }
  /** Everything Z3 has to know about before it hears a goal. */
  preamble(): string {
    const lits = [...this.literals];
    return ["(declare-sort Str 0)", "(declare-sort Ref 0)", "(declare-fun str_len (Str) Int)", "(declare-fun str_less (Str Str) Bool)",
      ...this.declared.values(),
      ...(lits.length > 1 ? [`(assert (distinct ${lits.map(l => l[1]).join(" ")}))`] : []),
      ...lits.map(([s, t]) => `(assert (= (str_len ${t}) ${s.length}))`),
      "(assert (forall ((a Str)) (! (>= (str_len a) 0) :pattern ((str_len a)))))", "(assert (forall ((a Str)) (! (=> (= (str_len a) 0) (= a lit_)) :pattern ((str_len a)))))",
      "(assert (forall ((a Str)) (not (str_less a a))))", "(assert (forall ((a Str) (b Str)) (! (or (= a b) (str_less a b) (str_less b a)) :pattern ((str_less a b)))))",
      "(assert (forall ((a Str) (b Str) (c Str)) (! (=> (and (str_less a b) (str_less b c)) (str_less a c)) :pattern ((str_less a b) (str_less b c)))))",
      ...[...this.axioms].map(a => `(assert ${a})`)].join("\n");
  }
  must(what: string, goal: Term, st: State): void { if (!this.quiet && goal !== T) this.goals.push({ what, given: [...st.pc], goal }); }

  // Unknown values

  /** Any value of a type. `args` are the list positions it hangs from. */
  unknown(type: ts.Type, name: string, args: Term[] = [], depth = 0): Sym {
    const FL = ts.TypeFlags, call = (n: string) => (args.length ? `(${n} ${args.join(" ")})` : n), sorts = args.map(() => "Int"), vars = args.map((_, i) => `a${i}`);
    const forAll = (make: (t: (n: string) => Term) => Term) => { this.axioms.add(vars.length ? `(forall (${vars.map(v => `(${v} Int)`).join(" ")}) ${make(n => `(${n} ${vars.join(" ")})`)})` : make(n => n)); };
    if (depth > 8) return cant("a type is nested too deep");
    if (type.isStringLiteral()) return str(this.literal(type.value));
    if (type.isNumberLiteral()) return Number.isSafeInteger(type.value) ? num(whole(type.value)) : cant("a type holds a fraction");
    if (type.flags & FL.BooleanLiteral) return bool(this.checker.typeToString(type) === "true" ? T : F);
    if (type.flags & FL.Null) return nil;
    if (type.flags & (FL.Undefined | FL.Void)) return undef;
    if (type.flags & FL.Boolean) { this.declare(name, sorts, "Bool"); return bool(call(name)); }
    if (type.flags & FL.Number) { this.assumed.add("numbers are whole"); this.declare(name, sorts, "Int"); return num(call(name)); }
    if (type.flags & FL.String) { this.declare(name, sorts, "Str"); return str(call(name)); }
    if (type.flags & FL.TypeParameter) { this.declare(name, sorts, "Ref"); return { k: "opaque", t: call(name) }; }
    if (type.isUnion()) {
      if (type.types.every(t => t.isStringLiteral())) {
        this.declare(name, sorts, "Str");
        const lits = type.types.map(t => this.literal((t as ts.StringLiteralType).value));
        forAll(t => or(...lits.map(l => same(t(name), l))));
        return str(call(name));
      }
      const tag = `${name}_is`;
      this.declare(tag, sorts, "Int");
      forAll(t => and(most("0", t(tag)), less(t(tag), whole(type.types.length))));
      return { k: "any", alts: type.types.map((t, i) => ({ g: same(call(tag), whole(i)), v: this.unknown(t, `${name}_u${i}`, args, depth + 1) })) };
    }
    if (type.getCallSignatures().length) return cant("it is given a function");
    const ref = `${name}_ref`;
    if (this.checker.isArrayType(type)) {
      const item = this.checker.getTypeArguments(type as ts.TypeReference)[0]!, len = `${name}_len`;
      this.declare(ref, sorts, "Ref"); this.declare(len, sorts, "Int");
      forAll(t => and(most("0", t(len)), most(t(len), LONGEST)));
      return { k: "arr", id: { ref: call(ref) }, len: call(len), at: i => this.unknown(item, `${name}_at`, [...args, i], depth + 1) };
    }
    if (type.flags & FL.Object || type.isIntersection()) {
      const props = this.checker.getPropertiesOfType(type), from = type.symbol?.declarations?.[0]?.getSourceFile().fileName ?? "";
      if (/lib\.[\w.]+\.d\.ts$/.test(from) && !type.aliasSymbol) return cant(`it uses a ${this.checker.typeToString(type)}`);
      this.declare(ref, sorts, "Ref");
      return { k: "obj", id: { ref: call(ref) }, keys: props.map(p => p.name), get: k => { const p = props.find(p => p.name === k); return p ? this.unknown(this.checker.getTypeOfSymbol(p), `${name}_${k.replace(/\W/g, "_")}`, args, depth + 1) : undef; } };
    }
    return cant(`it can't work with a ${this.checker.typeToString(type)}`);
  }

  // Lists

  private made(): Id { return { made: this.n++, many: this.inList > 0 }; }
  /** Works something out for any one position, and gives it as a function of that position. */
  private forEachItem<R>(list: Extract<Sym, { k: "arr" }>, st: State, one: (item: Sym, i: Term, st: State) => R): (i: Term) => R {
    const i = this.fresh("Int", "i");
    this.inList++;
    try { one(list.at(i), i, { env: st.env, pc: [...st.pc, inside(i, list.len)] }); } finally { this.inList--; }
    return at => { this.quiet++; this.inList++; try { return one(list.at(at), at, st); } finally { this.quiet--; this.inList--; } };
  }
  private every(list: Extract<Sym, { k: "arr" }>, st: State, rule: (item: Sym, i: Term, st: State) => Term): Term {
    const of = this.forEachItem(list, st, rule), n = /^\d$/.test(list.len) ? Number(list.len) : -1;
    if (n >= 0) return and(...Array.from({ length: n }, (_, i) => of(whole(i))));
    const v = `k_${this.n++}`, body = of(v);
    return body === T ? T : `(forall ((${v} Int)) ${implies(inside(v, list.len), body)})`;
  }
  private outside(why: string): void { if (this.inList) cant(`it calls ${why} inside another list's callback`); }
  private listMethod(self: Extract<Sym, { k: "arr" }>, name: string, node: ts.CallExpression, st: State): Sym {
    const args = node.arguments.map(a => (ts.isSpreadElement(a) ? cant("it spreads a list into a call") : this.expr(a, st)));
    const call = (item: Sym, i: Term, s: State) => this.call(args[0] ?? cant("a callback is missing"), [item, num(i), self], s, node);
    const int = (v: Sym | undefined, or_: Term): Term => (v === undefined || v.k === "undef" ? or_ : v.k === "num" ? v.t : cant("a position isn't a number"));
    /** A position as slice and splice read it: below 0 counts from the end, and it never leaves the list. */
    const clamp = (t: Term): Term => { const from = ite(less(t, "0"), plus(self.len, t), t); return ite(less(from, "0"), "0", ite(less(self.len, from), self.len, from)); };
    switch (name) {
      case "every": return bool(this.every(self, st, (x, i, s) => truthy(call(x, i, s))));
      case "some": return bool(not(this.every(self, st, (x, i, s) => not(truthy(call(x, i, s))))));
      case "includes": return bool(not(this.every(self, st, x => not(identical(x, args[0]!)))));
      case "map": { const of = this.forEachItem(self, st, call); return { k: "arr", id: this.made(), len: self.len, at: of }; }
      case "find": case "findIndex": case "indexOf": {
        this.outside(name);
        const at = this.fresh("Int", "found"), test = name === "indexOf" ? (x: Sym) => identical(x, args[0]!) : (x: Sym, i: Term, s: State) => truthy(call(x, i, s)), of = this.forEachItem(self, st, test), v = `k_${this.n++}`;
        this.axioms.add(or(and(same(at, whole(-1)), `(forall ((${v} Int)) ${implies(inside(v, self.len), not(of(v)))})`), and(inside(at, self.len), of(at), `(forall ((${v} Int)) ${implies(and(most("0", v), less(v, at)), not(of(v)))})`)));
        return name === "find" ? pick(same(at, whole(-1)), undef, self.at(at)) : num(at);
      }
      case "filter": {
        this.outside(name);
        const len = this.fresh("Int", "kept"), from = `from_${this.n++}`, to = `to_${this.n++}`, of = this.forEachItem(self, st, (x, i, s) => truthy(call(x, i, s)));
        this.declare(from, ["Int"], "Int"); this.declare(to, ["Int"], "Int");
        // `from` says where each kept item was, in order. `to` says where each item that passes went.
        for (const a of [and(most("0", len), most(len, self.len)),
          `(forall ((j Int)) (! ${implies(inside("j", len), and(inside(`(${from} j)`, self.len), of(`(${from} j)`), same(`(${to} (${from} j))`, "j")))} :pattern ((${from} j))))`,
          `(forall ((j Int) (k Int)) (! ${implies(and(most("0", "j"), less("j", "k"), less("k", len)), less(`(${from} j)`, `(${from} k)`))} :pattern ((${from} j) (${from} k))))`,
          `(forall ((i Int)) (! ${implies(and(inside("i", self.len), of("i")), and(inside(`(${to} i)`, len), same(`(${from} (${to} i))`, "i")))} :pattern ((${to} i))))`, ...this.reach(self, of, to)]) this.axioms.add(a);
        return { k: "arr", id: this.made(), len, at: j => self.at(`(${from} ${j})`) };
      }
      case "at": { const i = int(args[0], "0"), j = ite(less(i, "0"), plus(self.len, i), i); return pick(inside(j, self.len), self.at(j), undef); }
      case "slice": { const a = clamp(int(args[0], "0")), b = clamp(int(args[1], self.len)); return { k: "arr", id: this.made(), len: ite(less(a, b), minus(b, a), "0"), at: i => self.at(plus(a, i)) }; }
      case "toSpliced": {
        const a = clamp(int(args[0], "0")), rest = minus(self.len, a), asked = int(args[1], rest), gone = args.length === 1 ? rest : ite(less(asked, "0"), "0", ite(less(rest, asked), rest, asked)), more = args.slice(2), k = whole(more.length);
        return { k: "arr", id: this.made(), len: plus(minus(self.len, gone), k), at: i => pick(less(i, a), self.at(i), more.reduceRight<Sym>((next, m, j) => pick(same(i, plus(a, whole(j))), m, next), self.at(plus(minus(i, k), gone)))) };
      }
      case "with": { const i = int(args[0], "0"), j = ite(less(i, "0"), plus(self.len, i), i); this.must("with() is given a position in the list", inside(j, self.len), st); return { k: "arr", id: this.made(), len: self.len, at: x => pick(same(x, j), args[1]!, self.at(x)) }; }
      case "toSorted": {
        this.outside(name);
        const by = args[0] ?? cant("it sorts without saying how"), cmp = (x: Sym, y: Sym, s: State): Term => this.num(this.call(by, [x, y], s, node), s, "sorting");
        // Sorting says nothing useful unless the comparison is a real order, so that comes first.
        const [a, b, c] = ["a", "b", "c"].map(() => this.fresh("Int", "i")) as [Term, Term, Term], s: State = { env: st.env, pc: [...st.pc, inside(a, self.len), inside(b, self.len), inside(c, self.len)] };
        this.inList++;
        const ab = cmp(self.at(a), self.at(b), s), ba = cmp(self.at(b), self.at(a), s), bc = cmp(self.at(b), self.at(c), s), ac = cmp(self.at(a), self.at(c), s);
        this.must("the sort's comparison is a real order", and(same(less(ab, "0"), less("0", ba)), implies(and(most(ab, "0"), most(bc, "0")), most(ac, "0"))), s);
        const from = `from_${this.n++}`, to = `to_${this.n++}`, at = (j: Term) => self.at(`(${from} ${j})`);
        this.declare(from, ["Int"], "Int"); this.declare(to, ["Int"], "Int");
        this.quiet++;
        const inOrder = cmp(at("j"), at("k"), st);
        this.quiet--; this.inList--;
        for (const x of [
          `(forall ((j Int)) (! ${implies(inside("j", self.len), and(inside(`(${from} j)`, self.len), same(`(${to} (${from} j))`, "j")))} :pattern ((${from} j))))`,
          `(forall ((i Int)) (! ${implies(inside("i", self.len), and(inside(`(${to} i)`, self.len), same(`(${from} (${to} i))`, "i")))} :pattern ((${to} i))))`,
          `(forall ((j Int) (k Int)) (! ${implies(and(most("0", "j"), less("j", "k"), less("k", self.len)), most(inOrder, "0"))} :pattern ((${from} j) (${from} k))))`,
          ...this.reach(self, () => T, to)]) this.axioms.add(x);
        return { k: "arr", id: this.made(), len: self.len, at };
      }
      case "toReversed": return { k: "arr", id: this.made(), len: self.len, at: i => self.at(minus(minus(self.len, "1"), i)) };
      case "concat": return args.reduce<Sym>((all, a) => this.concat([all, a.k === "arr" ? a : cant("concat is given something that isn't a list")]), self);
      default: return cant(`it uses .${name}() on a list`);
    }
  }
  /** Tells Z3 to ask where each item went, whenever it looks at that item. */
  private reach(self: Extract<Sym, { k: "arr" }>, of: (i: Term) => Term, to: string): Term[] {
    const item = self.at("i"), seen = "t" in item ? item.t : item.k === "obj" && "ref" in item.id ? item.id.ref : null;
    return seen && /\bi\b/.test(seen) && seen.startsWith("(") && !seen.includes("ite") ? [`(forall ((i Int)) (! ${implies(and(inside("i", self.len), of("i")), inside(`(${to} i)`, self.len))} :pattern (${seen})))`] : [];
  }
  private concat(parts: Sym[]): Sym {
    const lists = parts.map(p => (p.k === "arr" ? p : cant("it spreads something that isn't a list")));
    const at = (i: Term): Sym => { const go = (k: number, off: Term): Sym => { const l = lists[k]!, here = l.at(minus(i, off)); return k === lists.length - 1 ? here : pick(less(i, plus(off, l.len)), here, go(k + 1, plus(off, l.len))); }; return go(0, "0"); };
    return { k: "arr", id: this.made(), len: lists.reduce((n, l) => plus(n, l.len), "0"), at: lists.length ? at : () => undef };
  }

  // Expressions

  private promises(sf: ts.SourceFile): Map<string, string> { let m = this.names.get(sf); if (!m) this.names.set(sf, (m = imported(sf))); return m; }
  private num(v: Sym, st: State, what = "arithmetic"): Term {
    if (v.k === "num") return v.t;
    const n = join(alts(this.only(v, x => x.k === "num", `${what} is only ever on a number`, st)));
    return n.k === "num" ? n.t : cant(`${what} on something that isn't a number`);
  }
  /** The value with its impossible cases left out, once it is shown that they are impossible. */
  private only(v: Sym, ok: (v: Sym) => boolean, what: string, st: State): Sym {
    const all = alts(v), good = all.filter(a => ok(a.v));
    if (good.length === all.length) return v;
    this.must(what, or(...good.map(a => a.g)), st);
    return good.length ? join(good) : cant(what);
  }
  private member(v: Sym, name: string, st: State, text: string): Sym {
    const there = this.only(v, x => x.k !== "null" && x.k !== "undef", `${text} isn't null or undefined where .${name} is read`, st);
    return join(alts(there).map(({ g, v }) => ({ g, v: v.k === "obj" ? v.get(name) : v.k === "arr" && name === "length" ? num(v.len) : v.k === "str" && name === "length" ? num(`(str_len ${v.t})`) : cant(`it reads .${name}`) })));
  }
  expr(n: ts.Expression, st: State): Sym {
    const K = ts.SyntaxKind;
    if (ts.isParenthesizedExpression(n) || ts.isSatisfiesExpression(n)) return this.expr(n.expression, st);
    if (ts.isAsExpression(n) || ts.isTypeAssertionExpression(n)) return n.type.getText() === "const" || this.exact === false ? this.expr(n.expression, st) : cant("it uses a cast");
    if (ts.isNonNullExpression(n)) { const v = this.expr(n.expression, st); return this.only(v, x => x.k !== "null" && x.k !== "undef", `${n.expression.getText()} is there, as the "!" says`, st); }
    if (ts.isNumericLiteral(n)) { const x = Number(n.text.replace(/_/g, "")); return Number.isSafeInteger(x) ? num(whole(x)) : cant("it uses a fraction"); }
    if (ts.isStringLiteralLike(n)) return str(this.literal(n.text));
    if (n.kind === K.TrueKeyword) return bool(T);
    if (n.kind === K.FalseKeyword) return bool(F);
    if (n.kind === K.NullKeyword) return nil;
    if (ts.isIdentifier(n)) return n.text === "undefined" ? undef : this.name(n, st);
    if (ts.isArrowFunction(n) || ts.isFunctionExpression(n)) {
      const look = (x: ts.Node): void => { if (ts.isIdentifier(x)) { const s = this.symbol(x); if (s && this.lets.has(s)) cant(`a callback uses ${x.text}, which changes`); } ts.forEachChild(x, look); };
      look(n.body);
      return { k: "fn", node: n, env: st.env, name: "a callback" };
    }
    if (ts.isTemplateExpression(n)) {
      const parts = [n.head.text, ...n.templateSpans.map(s => s.literal.text)], vals = n.templateSpans.map(s => this.expr(s.expression, st));
      return this.text(parts, vals);
    }
    if (ts.isPrefixUnaryExpression(n)) {
      if (n.operator === K.ExclamationToken) return bool(not(truthy(this.expr(n.operand, st))));
      if (n.operator === K.MinusToken) return num(minus("0", this.num(this.expr(n.operand, st), st)));
      return cant(`it uses ${n.getText()} inside an expression`);
    }
    if (ts.isTypeOfExpression(n)) return join(alts(this.expr(n.expression, st)).map(({ g, v }) => ({ g, v: str(this.literal(v.k === "num" ? "number" : v.k === "str" ? "string" : v.k === "bool" ? "boolean" : v.k === "undef" ? "undefined" : v.k === "fn" ? "function" : v.k === "opaque" ? cant("it asks what kind of thing a T is") : "object")) })));
    if (ts.isConditionalExpression(n)) { const c = truthy(this.expr(n.condition, st)); return c === T ? this.expr(n.whenTrue, st) : c === F ? this.expr(n.whenFalse, st) : pick(c, this.expr(n.whenTrue, { env: st.env, pc: [...st.pc, c] }), this.expr(n.whenFalse, { env: st.env, pc: [...st.pc, not(c)] })); }
    if (ts.isBinaryExpression(n)) return this.binary(n, st);
    if (ts.isPropertyAccessExpression(n)) {
      if (n.getText() === "Number.MAX_SAFE_INTEGER") return num(SAFE);
      const v = this.expr(n.expression, st);
      if (n.questionDotToken) return this.maybe(v, x => this.member(x, n.name.text, st, n.expression.getText()));
      return this.member(v, n.name.text, st, n.expression.getText());
    }
    if (ts.isElementAccessExpression(n)) return this.element(n, st);
    if (ts.isObjectLiteralExpression(n)) return this.object(n, st);
    if (ts.isArrayLiteralExpression(n)) {
      const parts: Sym[] = []; let run: Sym[] = [];
      const flush = () => { const items = run; if (items.length) parts.push({ k: "arr", id: this.made(), len: whole(items.length), at: i => items.reduceRight<Sym>((next, m, j) => (j === items.length - 1 ? m : pick(same(i, whole(j)), m, next)), undef) }); run = []; };
      for (const e of n.elements) { if (ts.isOmittedExpression(e)) cant("a list has a gap"); if (ts.isSpreadElement(e)) { flush(); parts.push(this.expr(e.expression, st)); } else run.push(this.expr(e, st)); }
      flush();
      return this.concat(parts);
    }
    if (ts.isCallExpression(n)) return this.callExpression(n, st);
    return cant(`it uses ${ts.SyntaxKind[n.kind]}`);
  }
  private maybe(v: Sym, then: (v: Sym) => Sym): Sym {
    const all = alts(v), there = all.filter(a => a.v.k !== "null" && a.v.k !== "undef");
    return there.length === all.length ? then(v) : there.length ? join([{ g: or(...there.map(a => a.g)), v: then(join(there)) }, { g: not(or(...there.map(a => a.g))), v: undef }]) : undef;
  }
  private text(parts: string[], vals: Sym[]): Sym {
    const sorts: string[] = [], args: Term[] = [], shape: string[] = [];
    if (!vals.length) return str(this.literal(parts.join("")));
    for (const v of vals) {
      const all = alts(v);
      for (const a of all) { if (!["num", "str", "bool", "null", "undef"].includes(a.v.k)) cant("it turns an object into text"); shape.push(a.v.k); if (a.v.k === "num" || a.v.k === "str" || a.v.k === "bool") { sorts.push(a.v.k === "num" ? "Int" : a.v.k === "str" ? "Str" : "Bool"); args.push(a.v.t); } if (all.length > 1) { sorts.push("Bool"); args.push(a.g); } }
      shape.push(";");
    }
    // The same pieces always give the same text. Nothing else is known about it, except when it can't be empty.
    const key = `${JSON.stringify(parts)} ${shape.join(" ")}`, f = `text_${[...key].reduce((h, c) => (Math.imul(h, 31) + c.charCodeAt(0)) >>> 0, 7)}`;
    if (!args.length) return cant("it joins text that is never a value");
    this.declare(f, sorts, "Str");
    const t = `(${f} ${args.join(" ")})`, sure = parts.reduce((k, p) => k + p.length, 0);
    if (sure) this.axioms.add(`(forall (${sorts.map((s, i) => `(p${i} ${s})`).join(" ")}) (! (>= (str_len (${f} ${sorts.map((_, i) => `p${i}`).join(" ")})) ${sure}) :pattern ((${f} ${sorts.map((_, i) => `p${i}`).join(" ")}))))`);
    return str(t);
  }
  private symbol(n: ts.Node): ts.Symbol | undefined {
    let s = ts.isShorthandPropertyAssignment(n.parent) && n.parent.name === n ? this.checker.getShorthandAssignmentValueSymbol(n.parent) : this.checker.getSymbolAtLocation(n);
    if (s && s.flags & ts.SymbolFlags.Alias) s = this.checker.getAliasedSymbol(s);
    return s;
  }
  private name(n: ts.Identifier, st: State): Sym {
    const s = this.symbol(n), v = s && st.env.get(s);
    if (v) return v;
    const d = s?.valueDeclaration;
    if (d && ts.isFunctionDeclaration(d) && d.body) return { k: "fn", node: d, env: new Map(), name: n.text };
    // A constant at the top of a file. Its own value can't depend on where it is used.
    if (d && ts.isVariableDeclaration(d) && d.initializer && ts.isVariableDeclarationList(d.parent) && d.parent.flags & ts.NodeFlags.Const && ts.isSourceFile(d.parent.parent.parent)) {
      if (ts.isArrowFunction(d.initializer) || ts.isFunctionExpression(d.initializer)) return { k: "fn", node: d.initializer, env: new Map(), name: n.text };
      return this.expr(d.initializer, { env: new Map(), pc: [] });
    }
    return cant(`it uses ${n.text}, which isn't worked out here`);
  }
  private object(n: ts.ObjectLiteralExpression, st: State): Sym {
    const fields = new Map<string, Sym>();
    for (const p of n.properties) {
      if (ts.isSpreadAssignment(p)) {
        const v = this.expr(p.expression, st);
        const from = alts(v).filter(a => a.v.k !== "null" && a.v.k !== "undef");
        if (from.length !== 1 || alts(v).length !== 1 || from[0]!.v.k !== "obj") return cant("it spreads a value that may take several shapes");
        const o = from[0]!.v;
        for (const k of o.keys) fields.set(k, o.get(k));
      } else if (ts.isPropertyAssignment(p) && !ts.isComputedPropertyName(p.name)) fields.set(ts.isStringLiteralLike(p.name) ? p.name.text : p.name.getText(), this.expr(p.initializer, st));
      else if (ts.isShorthandPropertyAssignment(p)) fields.set(p.name.text, this.name(p.name, st));
      else return cant("it makes an object with a method or a computed name");
    }
    return { k: "obj", id: this.made(), keys: [...fields.keys()], get: k => fields.get(k) ?? undef };
  }
  private element(n: ts.ElementAccessExpression, st: State): Sym {
    const list = this.expr(n.expression, st), i = this.expr(n.argumentExpression, st), text = n.expression.getText();
    const read = (l: Sym): Sym => {
      const there = this.only(l, x => x.k !== "null" && x.k !== "undef", `${text} is there where it is read`, st);
      return join(alts(there).map(({ g, v }) => {
        if (v.k === "obj" && i.k === "str") { const key = [...this.literals].find(([, t]) => t === i.t)?.[0]; return { g, v: key === undefined ? cant("it reads a field whose name isn't known") : v.get(key) }; }
        if (v.k !== "arr") return cant("it reads a position of something that isn't a list");
        // A position that may be null reads nothing: JavaScript looks for a field named "null".
        return { g, v: join(alts(i).map(({ g, v: at }) => ({ g, v: at.k === "num" ? (this.exact && this.must(`${n.getText()} is inside the list`, inside(at.t, v.len), { env: st.env, pc: [...st.pc, g] }), pick(inside(at.t, v.len), v.at(at.t), undef)) : at.k === "null" || at.k === "undef" ? undef : cant("a position isn't a number") }))) };
      }));
    };
    return n.questionDotToken ? this.maybe(list, read) : read(list);
  }
  /** Arithmetic that JavaScript would do exactly. In an exact function, that has to be shown. */
  private arithmetic(op: ts.SyntaxKind, l: Sym, r: Sym, st: State, text: string): Sym {
    const K = ts.SyntaxKind;
    if (op === K.PlusToken && [...alts(l), ...alts(r)].some(a => a.v.k === "str")) return this.text(["", "", ""], [l, r]);
    const a = this.num(l, st), b = this.num(r, st);
    if (op === K.PercentToken) { this.must(`${text} doesn't divide by zero`, not(same(b, "0")), st); const m = `(mod ${ite(less(a, "0"), minus("0", a), a)} ${ite(less(b, "0"), minus("0", b), b)})`; return num(ite(less(a, "0"), minus("0", m), m)); }
    const t = op === K.PlusToken ? plus(a, b) : op === K.MinusToken ? minus(a, b) : op === K.AsteriskToken ? times(a, b) : cant(op === K.SlashToken ? "it divides outside Math.floor, Math.ceil and Math.round" : `it uses ${text}`);
    if (this.exact) this.must(`${text} stays small enough to be exact`, and(most(minus("0", SAFE), t), most(t, SAFE)), st); else this.assumed.add("numbers stay small enough to be exact");
    return num(t);
  }
  private binary(n: ts.BinaryExpression, st: State): Sym {
    const K = ts.SyntaxKind, op = n.operatorToken.kind;
    if (op >= K.FirstAssignment && op <= K.LastAssignment) return cant("it assigns inside an expression");
    const l = this.expr(n.left, st), more = (t: Term) => this.expr(n.right, { env: st.env, pc: [...st.pc, t] });
    if (op === K.AmpersandAmpersandToken) { const t = truthy(l); return t === F ? l : t === T ? this.expr(n.right, st) : l.k === "bool" ? pick(t, more(t), bool(F)) : pick(t, more(t), l); }
    if (op === K.BarBarToken) { const t = truthy(l); return t === T ? l : t === F ? this.expr(n.right, st) : l.k === "bool" ? pick(t, bool(T), more(not(t))) : pick(t, l, more(not(t))); }
    if (op === K.QuestionQuestionToken) { const there = or(...alts(l).filter(a => a.v.k !== "null" && a.v.k !== "undef").map(a => a.g)), good = alts(l).filter(a => a.v.k !== "null" && a.v.k !== "undef"); return there === T ? l : !good.length ? this.expr(n.right, st) : pick(there, join(good), more(not(there))); }
    const r = this.expr(n.right, st);
    switch (op) {
      case K.EqualsEqualsEqualsToken: return bool(identical(l, r));
      case K.ExclamationEqualsEqualsToken: return bool(not(identical(l, r)));
      case K.LessThanToken: case K.GreaterThanToken: case K.LessThanEqualsToken: case K.GreaterThanEqualsToken: {
        const [a, b] = op === K.LessThanToken || op === K.LessThanEqualsToken ? [l, r] : [r, l], strict = op === K.LessThanToken || op === K.GreaterThanToken;
        if (a.k === "str" && b.k === "str") return bool(strict ? `(str_less ${a.t} ${b.t})` : not(`(str_less ${b.t} ${a.t})`));
        const x = this.num(a, st, "a comparison"), y = this.num(b, st, "a comparison");
        return bool(strict ? less(x, y) : most(x, y));
      }
      default: return this.arithmetic(op, l, r, st, n.getText());
    }
  }
  /** floor(a / b) for whole numbers. SMT-LIB's div rounds down when b is above 0. */
  private floor(a: Term, b: Term): Term { return ite(less("0", b), `(div ${a} ${b})`, `(div ${minus("0", a)} ${minus("0", b)})`); }
  private math(name: string, n: ts.CallExpression, st: State): Sym {
    const first = n.arguments[0];
    if (["floor", "ceil", "round", "trunc"].includes(name) && first) {
      let d: ts.Expression = first;
      while (ts.isParenthesizedExpression(d)) d = d.expression;
      if (!ts.isBinaryExpression(d) || d.operatorToken.kind !== ts.SyntaxKind.SlashToken) return num(this.num(this.expr(first, st), st));
      const a = this.num(this.expr(d.left, st), st), b = this.num(this.expr(d.right, st), st);
      this.must(`${d.getText()} doesn't divide by zero`, not(same(b, "0")), st);
      if (!this.exact) this.assumed.add("numbers stay small enough to be exact");
      // A quotient of two exact numbers rounds in JavaScript before floor sees it, so both have to be small.
      this.must(`${d.getText()} is small enough to round the right way`, and(...[a, b].map(x => and(less(whole(-(2 ** 50)), x), less(x, whole(2 ** 50))))), st);
      if (name === "floor") return num(this.floor(a, b));
      if (name === "ceil") return num(minus("0", this.floor(minus("0", a), b)));
      if (name === "trunc") return num(ite(same(less(a, "0"), less(b, "0")), this.floor(a, b), minus("0", this.floor(minus("0", a), b))));
      return num(this.floor(plus(times("2", a), b), times("2", b)));
    }
    const args = n.arguments.map(a => this.num(this.expr(a, st), st));
    if (name === "abs" && args[0]) return num(ite(less(args[0], "0"), minus("0", args[0]), args[0]));
    if ((name === "min" || name === "max") && args.length) return num(args.reduce((a, b) => (name === "min" ? ite(less(b, a), b, a) : ite(less(a, b), b, a))));
    return cant(`it uses Math.${name}`);
  }
  private callExpression(n: ts.CallExpression, st: State): Sym {
    const f = n.expression, names = this.promises(n.getSourceFile()), p = promiseCall(n, names);
    if (p?.name === "reveal") { const v = this.expr(n.arguments[0]!, st); return v.k === "ghost" ? v.v : cant("it reveals something that isn't a ghost value"); }
    if (p?.name === "ghost") return { k: "ghost", v: this.call(this.expr(n.arguments[0]!, st), [], st, n) };
    if (p) return cant(`it uses ${p.name} inside an expression`);
    if (ts.isPropertyAccessExpression(f)) {
      const on = f.expression.getText();
      if (on === "Math") return this.math(f.name.text, n, st);
      if (on === "Number" && ["isInteger", "isSafeInteger", "isFinite", "isNaN"].includes(f.name.text)) {
        const v = this.expr(n.arguments[0]!, st);
        if (f.name.text === "isNaN") return bool(F);
        const t = this.num(v, st), is = this.wholes.get(t) ?? T;
        return bool(f.name.text === "isSafeInteger" ? and(is, most(minus("0", SAFE), t), most(t, SAFE)) : is);
      }
      const self = this.expr(f.expression, st), go = (s: Sym): Sym => {
        const there = this.only(s, x => x.k !== "null" && x.k !== "undef", `${on} is there where .${f.name.text}() is called`, st), all = alts(there);
        if (all.length !== 1) return cant(`it calls .${f.name.text}() on a value that may take several shapes`);
        const v = all[0]!.v;
        return v.k === "arr" ? this.listMethod(v, f.name.text, n, st) : cant(`it calls .${f.name.text}()`);
      };
      return f.questionDotToken ? this.maybe(self, go) : go(self);
    }
    const callee = this.expr(f, st), args = n.arguments.map(a => (ts.isSpreadElement(a) ? cant("it spreads a list into a call") : this.expr(a, st)));
    return this.call(callee, args, st, n);
  }
  /** Whether a function may run off its end, going by its type. A switch that covers every case never does. */
  mayEnd(f: ts.Node): boolean { const sig = this.checker.getSignatureFromDeclaration(f as ts.FunctionDeclaration), t = sig && this.checker.getReturnTypeOfSignature(sig); return !t || (t.isUnion() ? t.types : [t]).some(x => !!(x.flags & (ts.TypeFlags.Undefined | ts.TypeFlags.Void | ts.TypeFlags.Any))); }
  /** Whether each number a function was given is whole, when its own promise has to say so. */
  readonly wholes = new Map<Term, Term>();

  /** Calls a function by running its body here. */
  call(f: Sym, args: Sym[], st: State, at: ts.Node): Sym {
    if (f.k !== "fn") return cant(`it calls ${at.getText().split("(")[0]}, whose code isn't known here`);
    if (this.depth >= MAX_DEPTH) return cant(`${f.name} calls itself, or calls go too deep`);
    if (isAsync(f.node) || (f.node as ts.FunctionDeclaration).asteriskToken) return cant("it waits for something");
    this.depth++;
    const outer = this.onEnsures, exact = this.exact;
    this.onEnsures = null;
    if (outer !== null || this.depth > 1) this.exact = exact && isInside(f.node, at);
    try {
      const env = new Map(f.env);
      for (const [i, p] of f.node.parameters.entries()) { if (p.dotDotDotToken || p.initializer) return cant("a function has optional arguments"); this.bind(p.name, args[i] ?? undef, env, st); }
      const body = f.node.body!;
      if (!ts.isBlock(body)) return this.expr(body, { env, pc: st.pc });
      const results = this.block(body.statements, { env, pc: st.pc }, f), out: { g: Term; v: Sym }[] = [];
      for (const r of results) {
        const g = and(...r.st.pc.slice(st.pc.length));
        if (r.kind === "throw") this.must(`${f.name} doesn't throw here`, implies(and(...r.st.pc), this.mayThrow), { env, pc: [] });
        else if (r.kind !== "return" && !this.mayEnd(f.node)) this.must(`${f.name} always returns something`, F, r.st);
        else out.push({ g, v: r.kind === "return" ? r.v : undef });
      }
      return out.length ? join(out) : cant(`${f.name} never returns`);
    } finally { this.depth--; this.onEnsures = outer; this.exact = exact; }
  }
  bind(name: ts.BindingName, v: Sym, env: Env, st: State): void {
    if (ts.isIdentifier(name)) { const s = this.checker.getSymbolAtLocation(name); if (s) env.set(s, v); return; }
    if (ts.isArrayBindingPattern(name)) return void cant("it takes a list apart");
    for (const e of name.elements) {
      if (e.dotDotDotToken || e.initializer || (e.propertyName && ts.isComputedPropertyName(e.propertyName))) cant("it takes an object apart with a default or a rest");
      this.bind(e.name, this.member(v, (e.propertyName ?? e.name).getText(), st, "the value taken apart"), env, st);
    }
  }

  /** Two values that would look the same, whatever objects they are. */
  alike(a: Sym, b: Sym, st: State): Term {
    if (a.k === "any" || b.k === "any") return or(...alts(a).flatMap(x => alts(b).map(y => and(x.g, y.g, this.alike(x.v, y.v, st)))));
    if (a.k === "obj" && b.k === "obj") return and(...[...new Set([...a.keys, ...b.keys])].map(k => this.alike(a.get(k), b.get(k), st)));
    if (a.k === "arr" && b.k === "arr") return and(same(a.len, b.len), this.every(a, st, (x, i) => this.alike(x, b.at(i), st)));
    return identical(a, b);
  }

  // Statements

  block(list: readonly ts.Statement[], st: State, f: Fn | null): Result[] {
    let open: State[] = [{ env: new Map(st.env), pc: st.pc }];
    const done: Result[] = [];
    for (const s of list) {
      const next: State[] = [];
      for (const o of open) for (const r of this.statement(s, o, f)) if (r.kind === "next") next.push(r.st); else done.push(r);
      open = next;
      if (open.length + done.length > MAX_PATHS) cant("it has too many paths");
    }
    return [...done, ...open.map((st): Result => ({ kind: "next", st }))];
  }
  /** A list made in this function that no other name can reach, so changing it changes nothing else. */
  private ownList(n: ts.Identifier): boolean {
    const s = this.symbol(n), d = s?.valueDeclaration, f = d && enclosing(d);
    if (!s || !d || !f || !ts.isVariableDeclaration(d) || !d.initializer || !ts.isArrayLiteralExpression(d.initializer)) return false;
    let mine = true;
    const look = (x: ts.Node): void => {
      if (ts.isIdentifier(x) && x !== d.name && this.symbol(x) === s) {
        const p = x.parent;
        const read = (ts.isPropertyAccessExpression(p) && p.expression === x) || (ts.isElementAccessExpression(p) && p.expression === x) || (ts.isReturnStatement(p)) || (ts.isForOfStatement(p) && p.expression === x) || ts.isSpreadElement(p);
        if (!read || enclosing(x) !== f && !ts.isPropertyAccessExpression(p) && !ts.isElementAccessExpression(p)) mine = false;
      }
      ts.forEachChild(x, look);
    };
    look(f);
    return mine;
  }
  private assign(n: ts.Expression, v: Sym, st: State): void {
    const s = ts.isIdentifier(n) ? this.symbol(n) : undefined;
    if (!s || !st.env.has(s)) return void cant(`it changes ${n.getText()}`);
    st.env.set(s, v);
  }
  statement(s: ts.Statement, st: State, f: Fn | null): Result[] {
    const K = ts.SyntaxKind, next = (st2: State = st): Result[] => [{ kind: "next", st: st2 }], branch = (c: Term): State => ({ env: new Map(st.env), pc: [...st.pc, c] });
    if (ts.isBlock(s)) return this.block(s.statements, st, f).map(r => ({ ...r, st: { env: r.st.env, pc: r.st.pc } }));
    if (ts.isVariableStatement(s)) {
      for (const d of s.declarationList.declarations) {
        if (s.declarationList.flags & ts.NodeFlags.Let) { const x = ts.isIdentifier(d.name) && this.checker.getSymbolAtLocation(d.name); if (x) this.lets.add(x); }
        this.bind(d.name, d.initializer ? this.expr(d.initializer, st) : undef, st.env, st);
      }
      return next();
    }
    if (ts.isReturnStatement(s)) return [{ kind: "return", st, v: s.expression ? this.expr(s.expression, st) : undef }];
    if (ts.isThrowStatement(s)) return [{ kind: "throw", st }];
    if (ts.isIfStatement(s)) {
      const c = truthy(this.expr(s.expression, st)), out: Result[] = [];
      if (c !== F) out.push(...this.statement(s.thenStatement, branch(c), f));
      if (c !== T) out.push(...(s.elseStatement ? this.statement(s.elseStatement, branch(not(c)), f) : next(branch(not(c)))));
      return out;
    }
    if (ts.isSwitchStatement(s)) return this.switch(s, st, f);
    if (ts.isBreakStatement(s) && !s.label) return [{ kind: "break", st }];
    if (ts.isContinueStatement(s) && !s.label) return [{ kind: "continue", st }];
    if (ts.isExpressionStatement(s)) {
      const p = promiseCall(s, this.promises(s.getSourceFile()));
      if (p) return this.promise(p.name, p.call, st, f);
      this.effect(s.expression, st);
      return next();
    }
    if (ts.isForStatement(s) || ts.isWhileStatement(s) || ts.isForOfStatement(s)) return this.loop(s, st, f);
    if (s.kind === K.EmptyStatement || ts.isInterfaceDeclaration(s) || ts.isTypeAliasDeclaration(s)) return next();
    if (ts.isFunctionDeclaration(s) && s.name) { const x = this.checker.getSymbolAtLocation(s.name); if (x) st.env.set(x, { k: "fn", node: s, env: st.env, name: s.name.text }); return next(); }
    return cant(`it uses ${ts.isTryStatement(s) ? "try" : ts.SyntaxKind[s.kind]}`);
  }
  private effect(e: ts.Expression, st: State): void {
    const K = ts.SyntaxKind;
    if (ts.isBinaryExpression(e) && e.operatorToken.kind === K.EqualsToken) return this.assign(e.left, this.expr(e.right, st), st);
    const ops = new Map<ts.SyntaxKind, ts.SyntaxKind>([[K.PlusEqualsToken, K.PlusToken], [K.MinusEqualsToken, K.MinusToken], [K.AsteriskEqualsToken, K.AsteriskToken], [K.PercentEqualsToken, K.PercentToken]]), op = ts.isBinaryExpression(e) ? ops.get(e.operatorToken.kind) : undefined;
    if (ts.isBinaryExpression(e) && op !== undefined) return this.assign(e.left, this.arithmetic(op, this.expr(e.left, st), this.expr(e.right, st), st, e.getText()), st);
    if ((ts.isPostfixUnaryExpression(e) || ts.isPrefixUnaryExpression(e)) && (e.operator === K.PlusPlusToken || e.operator === K.MinusMinusToken)) return this.assign(e.operand, this.arithmetic(e.operator === K.PlusPlusToken ? K.PlusToken : K.MinusToken, this.expr(e.operand, st), num("1"), st, e.getText()), st);
    if (ts.isCallExpression(e) && ts.isPropertyAccessExpression(e.expression) && e.expression.name.text === "push" && ts.isIdentifier(e.expression.expression)) {
      const list = e.expression.expression, v = this.expr(list, st);
      if (v.k !== "arr" || !this.ownList(list)) return void cant(`it changes ${list.text}, which other code may hold too`);
      const more = e.arguments.map((a): Sym => (ts.isSpreadElement(a) ? cant("it spreads a list into push") : this.expr(a, st)));
      const id = v.id, next = this.concat([v, { k: "arr", id: this.made(), len: whole(more.length), at: i => more.reduceRight<Sym>((n, m, j) => (j === more.length - 1 ? m : pick(same(i, whole(j)), m, n)), undef) }]) as Extract<Sym, { k: "arr" }>;
      return this.assign(list, { ...next, id }, st);
    }
    if (ts.isCallExpression(e)) return void cant(`${e.expression.getText()} is called for what it does, not what it returns`);
    cant(`it does ${e.getText().slice(0, 40)}`);
  }
  private switch(s: ts.SwitchStatement, st: State, f: Fn | null): Result[] {
    const v = this.expr(s.expression, st), out: Result[] = [], clauses = s.caseBlock.clauses;
    let rest: Term[] = [];
    const run = (from: number, c: Term) => {
      let open: State[] = [{ env: new Map(st.env), pc: [...st.pc, c] }];
      for (const clause of clauses.slice(from)) { const nextOpen: State[] = []; for (const o of open) for (const r of this.block(clause.statements, o, f)) { if (r.kind === "next") nextOpen.push(r.st); else if (r.kind === "break") out.push({ kind: "next", st: r.st }); else out.push(r); } open = nextOpen; }
      out.push(...open.map((st): Result => ({ kind: "next", st })));
    };
    let otherwise = -1;
    for (const [i, c] of clauses.entries()) {
      if (ts.isDefaultClause(c)) { otherwise = i; continue; }
      const hit = identical(v, this.expr(c.expression, st)), here = and(...rest.map(not), hit);
      if (here !== F) run(i, here);
      rest = [...rest, hit];
    }
    const none = and(...rest.map(not));
    if (none !== F) { if (otherwise >= 0) run(otherwise, none); else out.push({ kind: "next", st: { env: new Map(st.env), pc: [...st.pc, none] } }); }
    return out;
  }

  /** A loop is known only by its claims: true at the start, and kept by each turn. */
  private loop(s: ts.ForStatement | ts.WhileStatement | ts.ForOfStatement, st: State, f: Fn | null): Result[] {
    this.outside("a loop");
    const names = this.promises(s.getSourceFile()), start: State = { env: new Map(st.env), pc: [...st.pc] }, body = ts.isBlock(s.statement) ? [...s.statement.statements] : [s.statement];
    const isForm = (x: ts.Statement, name: string) => promiseCall(x, names)?.name === name;
    const claims = body.filter(x => isForm(x, "claim")), measures = body.filter(x => isForm(x, "decreases")), rest = body.filter(x => !isForm(x, "claim") && !isForm(x, "decreases"));
    if (rest.length && body.indexOf(rest[0]!) < body.findLastIndex(x => isForm(x, "claim") || isForm(x, "decreases"))) return cant("a loop's claims have to come first in its body");
    let list: Extract<Sym, { k: "arr" }> | null = null;
    if (ts.isForStatement(s) && s.initializer) { if (!ts.isVariableDeclarationList(s.initializer)) return cant("a loop reuses a variable"); for (const d of s.initializer.declarations) { const x = this.checker.getSymbolAtLocation(d.name); if (x) this.lets.add(x); this.bind(d.name, d.initializer ? this.expr(d.initializer, start) : undef, start.env, start); } }
    if (ts.isForOfStatement(s)) { const l = this.expr(s.expression, start); if (l.k !== "arr" || !ts.isVariableDeclarationList(s.initializer)) return cant("it loops over something that isn't a list"); list = l; }
    const rule = (c: ts.Statement, at: State) => truthy(this.expr(promiseCall(c, names)!.call.arguments[1]!, at)), label = (c: ts.Statement) => { const a = promiseCall(c, names)!.call.arguments[0]; return a && ts.isStringLiteralLike(a) ? a.text : "claim"; };
    for (const c of claims) this.must(`"${label(c)}" holds when the loop starts`, rule(c, start), start);

    // Forget everything the loop changes, and keep only what the claims say about it.
    const changed = new Set<ts.Symbol>(), look = (n: ts.Node): void => {
      const t = ts.isBinaryExpression(n) && n.operatorToken.kind >= ts.SyntaxKind.FirstAssignment && n.operatorToken.kind <= ts.SyntaxKind.LastAssignment ? n.left : (ts.isPostfixUnaryExpression(n) || ts.isPrefixUnaryExpression(n)) && (n.operator === ts.SyntaxKind.PlusPlusToken || n.operator === ts.SyntaxKind.MinusMinusToken) ? n.operand : null;
      if (ts.isCallExpression(n) && ts.isPropertyAccessExpression(n.expression) && n.expression.name.text === "push" && ts.isIdentifier(n.expression.expression)) { const x = this.symbol(n.expression.expression); if (x) changed.add(x); }
      if (t) { const x = this.symbol(t); if (x) changed.add(x); else cant(`a loop changes ${t.getText()}`); }
      ts.forEachChild(n, look);
    };
    for (const x of rest) look(x);
    if (ts.isForStatement(s) && s.incrementor) look(s.incrementor);
    const mid: State = { env: new Map(start.env), pc: [...start.pc] };
    for (const x of changed) if (mid.env.has(x)) mid.env.set(x, this.unknown(this.checker.getWidenedType(this.checker.getTypeOfSymbolAtLocation(x, s)), `turn_${this.n++}`));
    const turn = list ? this.fresh("Int", "turn") : null;
    if (turn && list) mid.pc.push(most("0", turn), most(turn, list.len));
    this.quiet++;
    try { for (const c of claims) mid.pc.push(rule(c, mid)); } finally { this.quiet--; }
    const cond = ts.isForOfStatement(s) ? less(turn!, list!.len) : ts.isForStatement(s) ? (s.condition ? truthy(this.expr(s.condition, mid)) : T) : truthy(this.expr(s.expression, mid));
    const go: State = { env: new Map(mid.env), pc: [...mid.pc, cond] }, out: Result[] = [{ kind: "next", st: { env: mid.env, pc: [...mid.pc, not(cond)] } }];
    if (this.total && !list && !measures.length) this.must("the loop ends. It needs a decreases()", F, go);
    const size = (at: State) => measures.map(m => this.num(this.expr(promiseCall(m, names)!.call.arguments[0]!, at), at));
    const before = size(go);
    for (const m of before) this.must("the measure never goes below 0", most("0", m), go);
    if (ts.isForOfStatement(s)) this.bind((s.initializer as ts.VariableDeclarationList).declarations[0]!.name, list!.at(turn!), go.env, go);
    for (const r of this.block(rest, go, f)) {
      if (r.kind === "return" || r.kind === "throw") { out.push(r); continue; }
      if (r.kind === "break") { out.push({ kind: "next", st: r.st }); continue; }
      if (ts.isForStatement(s) && s.incrementor) this.effect(s.incrementor, r.st);
      for (const c of claims) this.must(`each turn of the loop keeps "${label(c)}"`, rule(c, r.st), r.st);
      size(r.st).forEach((m, i) => this.must("the measure gets smaller on each turn", less(m, before[i]!), r.st));
    }
    return out;
  }

  private promise(name: string, call: ts.CallExpression, st: State, f: Fn | null): Result[] {
    const next: Result[] = [{ kind: "next", st }], arg = (i: number) => this.expr(call.arguments[i]!, st), top = this.onEnsures !== null;
    switch (name) {
      case "requires": {
        const c = truthy(arg(0));
        // The caller has to show this. For the function being proved, it is given.
        if (!top) this.must(`${f?.name ?? "a function"} gets what it requires`, c, st);
        return [{ kind: "next", st: { env: st.env, pc: [...st.pc, c] } }];
      }
      case "claim": { const c = truthy(arg(1)), a = call.arguments[0]; this.must(`"${a && ts.isStringLiteralLike(a) ? a.text : "claim"}" is true`, c, st); return [{ kind: "next", st: { env: st.env, pc: [...st.pc, c] } }]; }
      case "assume": { const a = call.arguments[0]; this.assumed.add(a && ts.isStringLiteralLike(a) ? a.text : "an assumption"); return [{ kind: "next", st: { env: st.env, pc: [...st.pc, truthy(arg(1))] } }]; }
      case "exact": if (top) this.exact = true; return next;
      case "total": if (top) { if (call.arguments.length) return cant("total() has a condition"); this.total = true; } return next;
      case "throwsOnlyIf": if (top) this.mayThrow = truthy(arg(0)); return next;
      case "ensures": if (top) this.onEnsures!(arg(0), st); return next;
      case "decreases": return cant("it calls itself");
      default: return cant(`it uses ${name}()`);
    }
  }
}
const isInside = (inner: ts.Node, at: ts.Node): boolean => { const f = (n: ts.Node): ts.Node | null => { for (let p: ts.Node | undefined = n.parent; p; p = p.parent) if (ts.isFunctionDeclaration(p) || (ts.isFunctionLike(p) && ts.isVariableDeclaration(p.parent))) return p; return null; }; const a = f(inner); return a !== null && a === f(at); };
