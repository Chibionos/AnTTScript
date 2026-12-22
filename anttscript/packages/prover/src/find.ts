// Finds certificates with exact fractions. Nothing here is trusted: a wrong
// answer is caught by certificate.ts.
import type { Screen } from "anttscript-screen";
import { certifies, encode } from "./certificate.ts";
import type { Certificate } from "./certificate.ts";
import { obligations, TooManyCases, usualAssumptions } from "./obligations.ts";
import type { Assumptions, Obligation } from "./obligations.ts";

interface Q { n: bigint; d: bigint }
const gcd = (a: bigint, b: bigint): bigint => { while (b) [a, b] = [b, a % b]; return a < 0n ? -a : a; };
const q = (n: bigint, d = 1n): Q => { const g = gcd(n, d) || 1n; return d < 0n ? { n: -n / g, d: -d / g } : { n: n / g, d: d / g }; };
const mul = (a: Q, b: Q) => q(a.n * b.n, a.d * b.d), minus = (a: Q, b: Q) => q(a.n * b.d - b.n * a.d, a.d * b.d), over = (a: Q, b: Q) => q(a.n * b.d, a.d * b.n);

/** Simplex, first phase only, with Bland's rule so it always ends. */
export function findCertificate(o: Obligation): Certificate | null {
  const facts = [...o.facts, o.opposite], vars = [...new Set(facts.flatMap(f => Object.keys(f.t)))], m = facts.length, rows = vars.length + 1;
  // Unknowns are the multipliers. Each variable must cancel, and the constants must add up to -1.
  const T: Q[][] = vars.map((v, r) => [...facts.map(f => q(BigInt(f.t[v] ?? 0))), ...Array.from({ length: rows }, (_, k) => q(k === r ? 1n : 0n)), q(0n)]);
  T.push([...facts.map(f => q(BigInt(-f.c))), ...Array.from({ length: rows }, (_, k) => q(k === vars.length ? 1n : 0n)), q(1n)]);
  const width = m + rows, basis = Array.from({ length: rows }, (_, r) => m + r), cost: Q[] = Array.from({ length: width + 1 }, (_, c) => (c >= m && c < width ? q(0n) : T.reduce((s, row) => minus(s, row[c]!), q(0n))));
  for (let guard = 0; guard < 5000; guard++) {
    const enter = cost.findIndex((c, i) => i < m && c.n < 0n);
    if (enter < 0) break;
    let leave = -1, best: Q | null = null;
    for (let r = 0; r < rows; r++) if (T[r]![enter]!.n > 0n) { const x = over(T[r]![width]!, T[r]![enter]!), d = best ? minus(x, best).n : -1n; if (d < 0n || (d === 0n && basis[r]! < basis[leave]!)) { best = x; leave = r; } }
    if (leave < 0) return null;
    const p = T[leave]![enter]!;
    T[leave] = T[leave]!.map(x => over(x, p));
    for (const row of [...T.filter((_, r) => r !== leave), cost]) { const k = row[enter]!; if (k.n) for (let c = 0; c <= width; c++) row[c] = minus(row[c]!, mul(k, T[leave]![c]!)); }
    basis[leave] = enter;
  }
  if (cost[width]!.n !== 0n) return null;
  const y = basis.flatMap((b, r) => (b < m && T[r]![width]!.n ? [[b, T[r]![width]!] as const] : [])), scale = y.reduce((s, [, v]) => (s / gcd(s, v.d)) * v.d, 1n);
  return y.map(([i, v]): [number, bigint] => [i, (v.n * scale) / v.d]).sort((a, b) => a[0] - b[0]);
}

export type LayoutProof = { ok: true; proof: string; obligations: number } | { ok: false; why: string };
export function proveLayout(screen: Screen, assume: Assumptions = usualAssumptions): LayoutProof {
  const certs: Certificate[] = [];
  try {
    for (const o of obligations(screen, assume)) {
      const c = findCertificate(o);
      if (!c || !certifies(o, c)) return { ok: false, why: `couldn't prove that ${o.what}` };
      certs.push(c);
    }
  } catch (e) { if (e instanceof TooManyCases) return { ok: false, why: `couldn't prove it: ${e.message}` }; throw e; }
  return { ok: true, proof: encode(certs), obligations: certs.length };
}
