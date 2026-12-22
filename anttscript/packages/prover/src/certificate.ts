// A proof is one small whole number per fact. Multiply each fact by its number
// and add them up. If every variable cancels and what is left is below zero,
// the facts and the goal's opposite can't all be true, so the goal holds.
// This file is all the host has to trust to accept a proof, along with
// obligations.ts and the layout rules it mirrors.
import { obligations, usualAssumptions } from "./obligations.ts";
import type { Assumptions, Obligation } from "./obligations.ts";
import type { Screen } from "anttscript-screen";

export type Certificate = [fact: number, times: bigint][];

export function certifies(o: Obligation, cert: Certificate): boolean {
  const total = new Map<string, bigint>();
  let rest = 0n;
  for (const [i, k] of cert) {
    const f = i === o.facts.length ? o.opposite : o.facts[i];
    if (!f || k < 0n) return false;
    rest += k * BigInt(f.c);
    for (const [v, x] of Object.entries(f.t)) total.set(v, (total.get(v) ?? 0n) + k * BigInt(x));
  }
  return rest < 0n && [...total.values()].every(x => x === 0n);
}

export function encode(certs: Certificate[]): string {
  const bytes: number[] = [], put = (n: bigint) => { do { const b = Number(n & 127n); n >>= 7n; bytes.push(n ? b | 128 : b); } while (n); };
  for (const c of certs) { put(BigInt(c.length)); for (const [i, k] of c) { put(BigInt(i)); put(k); } }
  return btoa(bytes.map(b => String.fromCharCode(b)).join(""));
}
export function* decode(text: string): Generator<Certificate, void> {
  const raw = atob(text);
  let at = 0;
  const get = (): bigint => { let n = 0n, s = 0n; for (;;) { if (at >= raw.length || s > 700n) throw new Error("the proof is cut short"); const b = raw.charCodeAt(at++); n |= BigInt(b & 127) << s; if (b < 128) return n; s += 7n; } };
  while (at < raw.length) { const n = Number(get()); if (n > 500) throw new Error("the proof is too large"); const c: Certificate = []; for (let i = 0; i < n; i++) c.push([Number(get()), get()]); yield c; }
}

/** The host's side. It works out the obligations itself and accepts only if every one is met. */
export function acceptProof(screen: Screen, proof: string, assume: Assumptions = usualAssumptions): { ok: true; obligations: number } | { ok: false; why: string } {
  try {
    const certs = decode(proof);
    let n = 0;
    for (const o of obligations(screen, assume)) { n++; const c = certs.next(); if (c.done || !certifies(o, c.value)) return { ok: false, why: `not proved: ${o.what}` }; }
    return certs.next().done ? { ok: true, obligations: n } : { ok: false, why: "the proof has parts nobody asked for" };
  } catch (e) { return { ok: false, why: e instanceof Error ? e.message : String(e) }; }
}
