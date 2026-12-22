// Works out what must be true for a generated screen to keep its important
// parts between the left and right edges: at every width, for every order up
// to a limit, and for item names of any length. Both sides use this file. The
// host never takes the list of obligations from whoever sent the proof.
import { buttonLabel, limits, money, phases, required, textWidth } from "anttscript-screen";
import type { Button, Node, Screen, Text } from "anttscript-screen";

/** A sum of variables times whole numbers, plus a constant. */
export interface Lin { c: number; t: Record<string, number> }
export const lin = (c: number, t: Record<string, number> = {}): Lin => ({ c, t });
export const add = (a: Lin, b: Lin, k = 1): Lin => {
  const t = { ...a.t };
  for (const [v, x] of Object.entries(b.t)) { const s = (t[v] ?? 0) + k * x; if (s) t[v] = s; else delete t[v]; }
  return { c: a.c + k * b.c, t };
};
const sub = (a: Lin, b: Lin) => add(a, b, -1);
const sum = (list: Lin[]) => list.reduce((a, b) => add(a, b), lin(0));

/** `facts` all say "this is at least 0". The goal's opposite must contradict them. */
export interface Obligation { what: string; facts: Lin[]; opposite: Lin }

export interface Assumptions { maxCents: number }
export const usualAssumptions: Assumptions = { maxCents: 99_999_999 };
export class TooManyCases extends Error {}

const GAP = 16, PAD = 20, LONGEST = 1_000_000;
const up = (text: string, size: number, strong?: boolean) => Math.ceil(textWidth(text, size, strong));

/** The narrowest and widest an amount can be drawn, digit by digit. */
export function amountRange(size: number, strong: boolean, maxCents: number): [number, number] {
  const digits = [..."0123456789"], by = digits.map(d => textWidth(d, size, strong)), thin = digits[by.indexOf(Math.min(...by))]!, wide = digits[by.indexOf(Math.max(...by))]!;
  return [up(money(0).replace(/\d/g, thin), size, strong), up(money(maxCents).replace(/\d/g, wide), size, strong)];
}

export function cuts(screen: Screen): [number, number][] {
  const at = new Set<number>([limits.minWidth, limits.maxWidth + 1]);
  const visit = (n: Node): void => { for (const w of [n.when?.from, n.when?.below, n.type === "row" ? n.stackBelow : undefined]) if (w !== undefined && w > limits.minWidth && w <= limits.maxWidth) at.add(w); if ("children" in n) n.children.forEach(visit); };
  visit(screen.root);
  const list = [...at].sort((a, b) => a - b);
  return list.slice(1).map((end, i) => [list[i]!, end - 1]);
}

export function* obligations(screen: Screen, assume: Assumptions = usualAssumptions, maxCases = 4000): Generator<Obligation> {
  let cases = 0;
  for (const [lo, hi] of cuts(screen)) {
    // Between two cuts the same parts are visible and the same rows are stacked.
    const visible = (n: Node) => lo >= (n.when?.from ?? 0) && lo < (n.when?.below ?? Infinity);
    const kids = (n: Node) => ("children" in n ? n.children.filter(visible) : []);
    const isRow = (n: Node) => n.type === "row" && lo >= (n.stackBelow ?? 0);

    // Try every way each "smaller of" and "larger of" can come out.
    let path: number[] = [], sizes: number[] = [];
    do {
      if (++cases > maxCases) throw new TooManyCases(`more than ${maxCases} cases`);
      const facts: Lin[] = [], seen = new Map<Node, Lin>(), amounts = new Map<Node, Lin>();
      let step = 0, fresh = 0;
      const fact = (l: Lin) => { facts.push(l); };
      // Known limits settle many comparisons without trying both ways.
      const bounds = new Map<string, [number, number]>([["W", [lo, hi]]]);
      const range = (l: Lin): [number, number] => { let a = l.c, b = l.c; for (const [v, k] of Object.entries(l.t)) { const [x, y] = bounds.get(v) ?? [-Infinity, Infinity]; a += k > 0 ? k * x : k * y; b += k > 0 ? k * y : k * x; } return [a, b]; };
      const choose = (n: number): number => { if (step === path.length) { path.push(0); sizes.push(n); } return path[step++]!; };
      const free = (min: Lin, max: Lin | null): Lin => { const name = `v${fresh++}`, v = lin(0, { [name]: 1 }); bounds.set(name, [range(min)[0], max ? range(max)[1] : Infinity]); fact(sub(v, min)); if (max) fact(sub(max, v)); return v; };
      const atLeast0 = (l: Lin): Lin => { const [a, b] = range(l); if (a >= 0) return l; if (b <= 0) return lin(0); if (choose(2) === 0) { fact(l); return l; } fact(sub(lin(0), l)); return lin(0); };
      const smaller = (a: Lin, b: Lin): Lin => { const [x, y] = range(sub(b, a)); if (x >= 0) return a; if (y <= 0) return b; if (choose(2) === 0) { fact(sub(b, a)); return a; } fact(sub(a, b)); return b; };
      const largest = (all: Lin[]): Lin => {
        const list = all.filter((a, i) => !all.some((b, j) => { if (i === j) return false; const [x] = range(sub(b, a)); return x > 0 || (x === 0 && j < i); }));
        if (list.length < 2) return list[0] ?? lin(0); const i = choose(list.length); list.forEach((l, j) => { if (j !== i) fact(sub(list[i]!, l)); }); return list[i]!; };

      const W = lin(0, { W: 1 });
      fact(sub(W, lin(lo))); fact(sub(lin(hi), W));

      const natural = (n: Node): Lin => {
        let v = seen.get(n);
        if (v) return v;
        if (n.type === "text") v = n.text !== undefined ? lin(up(n.text, n.size, n.strong)) : slot(n);
        else if (n.type === "button") v = button(n);
        else if (n.type === "sidebar") v = lin(n.width);
        else {
          const list = kids(n), pad = lin(2 * (n.padding ?? 0));
          v = !list.length ? pad : isRow(n) ? add(add(pad, sum(list.map(natural))), lin((list.length - 1) * (n.gap ?? 0))) : add(pad, largest(list.map(natural)));
        }
        seen.set(n, v);
        return v;
      };
      const slot = (n: Text): Lin => {
        const [min, max] = amountRange(n.size, n.strong ?? false, assume.maxCents), amount = free(lin(min), lin(max));
        amounts.set(n, amount);
        // The list can be empty, and names can be any length. The other labels are the host's own words.
        return n.slot === "items" ? free(lin(0), lin(LONGEST)) : add(amount, lin(GAP + up(n.slot === "fee" ? "Service fee" : "Total", n.size, n.strong)));
      };
      const button = (n: Button): Lin => { const w = phases.map(p => up(buttonLabel(n.slot, p), n.size, true) + 2 * PAD); return Math.min(...w) === Math.max(...w) ? lin(w[0]!) : free(lin(Math.min(...w)), lin(Math.max(...w))); };

      const placed: { n: Text | Button; x: Lin; w: Lin }[] = [];
      const place = (n: Node, x: Lin, w: Lin): void => {
        if (n.type === "text" || n.type === "button") { placed.push({ n, x, w }); return; }
        const pad = n.padding ?? 0, gap = n.gap ?? 0, list = kids(n), inner = atLeast0(sub(w, lin(2 * pad)));
        if (!list.length) return;
        if (isRow(n) && n.type === "row") {
          const widths = list.map(natural), used = add(sum(widths), lin((list.length - 1) * gap));
          const shrink = list.flatMap((c, i) => ((c.type === "text" && c.shrink) || c.type === "stack" || c.type === "row" ? [i] : [])), grow = list.flatMap((c, i) => (c.type === "button" && c.fill ? [i] : []));
          let slack = sub(inner, used);
          const [least, most] = range(slack);
          if (least >= 0 || (most >= 0 && choose(2) === 0)) { // everything fits
            fact(slack);
            if (grow.length) {
              if (grow.length === 1) widths[grow[0]!] = add(widths[grow[0]!]!, slack);
              else { const shares = grow.map(() => free(lin(0), null)); fact(sub(sum(shares), slack)); fact(sub(slack, sum(shares))); grow.forEach((i, k) => { widths[i] = add(widths[i]!, shares[k]!); }); }
              slack = lin(0);
            }
          } else {
            fact(sub(lin(-1), slack));
            if (shrink.length) {
              const target = atLeast0(add(sum(shrink.map(i => widths[i]!)), slack));
              if (shrink.length === 1) widths[shrink[0]!] = target;
              else { const parts = shrink.map(i => free(lin(0), add(widths[i]!, lin(shrink.length)))); fact(sub(sum(parts), target)); fact(sub(target, sum(parts))); shrink.forEach((i, k) => { widths[i] = parts[k]!; }); }
            }
            slack = lin(0);
          }
          const spread = n.justify === "between" && list.length > 1;
          let at = add(x, lin(pad));
          if (n.justify === "end") at = add(at, slack);
          else if (n.justify === "center") at = add(at, free(lin(0), slack));
          const extra = spread ? list.slice(1).map(() => free(lin(0), null)) : [];
          if (spread) { fact(sub(sum(extra), slack)); fact(sub(slack, sum(extra))); }
          list.forEach((c, i) => { place(c, at, widths[i]!); at = add(add(at, widths[i]!), add(lin(gap), extra[i] ?? lin(0))); });
        } else for (const c of list) {
          const stretch = c.type === "stack" || c.type === "row" || (c.type === "button" && c.fill) || (c.type === "text" && c.slot !== undefined);
          const cw = stretch ? inner : c.type === "text" ? smaller(natural(c), inner) : natural(c), align = n.type === "sidebar" ? "start" : n.align ?? "start";
          if (c.type === "text" && c.slot !== undefined) natural(c);
          const slack = align === "start" || stretch ? lin(0) : atLeast0(sub(inner, cw));
          place(c, add(add(x, lin(pad)), align === "end" ? slack : align === "center" ? free(lin(0), slack) : lin(0)), cw);
        }
      };
      place(screen.root, lin(0), W);

      const need = function* (what: string, goal: Lin): Generator<Obligation> { yield { what, facts, opposite: sub(lin(-1), goal) }; };
      for (const part of required) {
        const here = placed.filter(p => p.n.slot === part);
        // Which parts are visible can't change inside this stretch, so this needs no arithmetic.
        if (here.length !== 1) { yield { what: `${part} is drawn ${here.length} times from ${lo} to ${hi} px`, facts: [], opposite: lin(0) }; continue; }
        const { n, x, w } = here[0]!, stretch = `from ${lo} to ${hi} px`;
        yield* need(`${part} stays inside the left edge ${stretch}`, x);
        yield* need(`${part} stays inside the right edge ${stretch}`, sub(W, add(x, w)));
        const amount = amounts.get(n);
        if (n.type === "button") yield* need(`${part}'s label fits ${stretch}`, sub(add(w, lin(2 * PAD)), natural(n)));
        if (amount) yield* need(`${part}'s amount fits ${stretch}`, sub(w, amount));
      }
      // The next way through, in a fixed order, so both sides see the same list.
      path = path.slice(0, step); sizes = sizes.slice(0, step);
      while (path.length && path.at(-1) === sizes.at(-1)! - 1) { path.pop(); sizes.pop(); }
      if (path.length) path[path.length - 1]!++;
    } while (path.length);
  }
}
