// The one path to the live screen. A builder, AI or not, only ever hands over
// data. This checks it, sends it back with the reasons, and gives up after a
// few tries. The last good screen stays up the whole time.
import { check, explain, sayRanges, usualTests } from "anttscript-screen";
import type { Broken, Order, Report, Screen } from "anttscript-screen";

export interface Proposal { screen: unknown; note?: string }
export interface Ask {
  request: string; current: Screen;
  /** Every refused draft so far, newest last. */
  refused: { screen: unknown; reasons: string[]; broken: Broken[] }[];
}
export type Builder = (ask: Ask, signal?: AbortSignal) => Promise<Proposal>;
export interface Attempt { screen: unknown; note?: string; report: Report; ms: number; usual: { width: number; ok: boolean }[]; browser: string[] }
export type Outcome = { kind: "accepted"; screen: Screen; attempts: Attempt[] } | { kind: "kept the old screen"; attempts: Attempt[] };

export const MAX_TRIES = 4;

export interface LoopOptions {
  builder: Builder; request: string; current: Screen; order: Order; promises: readonly string[];
  /** Asks the real browser whether it puts things where the layout says. */
  confirm?: (screen: Screen) => string[];
  onAttempt?: (a: Attempt, accepted: boolean) => void | Promise<void>;
  signal?: AbortSignal;
}

export function judge(screen: unknown, order: Order, promises: readonly string[], confirm?: (s: Screen) => string[]): Attempt {
  const start = performance.now(), report = check(screen, order, { promises }), ms = performance.now() - start;
  return { screen, report, ms, usual: report.kind === "checked" ? usualTests(report.screen, order) : [], browser: report.kind === "checked" && report.ok && confirm ? confirm(report.screen) : [] };
}
export const passed = (a: Attempt): boolean => a.report.ok && a.browser.length === 0;
export const reasons = (a: Attempt): string[] =>
  a.report.kind === "unreadable" ? a.report.problems : [...a.report.broken.map(explain), ...a.browser];

export async function rebuild(o: LoopOptions): Promise<Outcome> {
  const attempts: Attempt[] = [], refused: Ask["refused"] = [];
  for (let i = 0; i < MAX_TRIES; i++) {
    const p = await o.builder({ request: o.request, current: o.current, refused }, o.signal);
    o.signal?.throwIfAborted();
    const a: Attempt = { ...judge(p.screen, o.order, o.promises, o.confirm), ...(p.note ? { note: p.note } : {}) };
    attempts.push(a);
    const ok = passed(a);
    await o.onAttempt?.(a, ok);
    if (ok && a.report.kind === "checked") return { kind: "accepted", screen: a.report.screen, attempts };
    refused.push({ screen: p.screen, reasons: reasons(a), broken: a.report.kind === "checked" ? a.report.broken : [] });
  }
  return { kind: "kept the old screen", attempts };
}
export { sayRanges };
