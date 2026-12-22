import type { AnttReport } from "anttscript-checker";
import { diffId, OURS, pullPage, putUnder, reportUrl, rowFor } from "./github.ts";
import type { PullPage } from "./github.ts";
import { cardsFor, panel } from "./view.ts";

export type Get = (url: string) => Promise<{ status?: number; text?: string; data?: string; error?: string }>;

/** Shows the report on the page that is open now. Returns how many cards sit beside code. */
export function start(doc: Document, get: Get, where: () => string): { look: () => Promise<number> } {
  let page: PullPage | null = null, report: AnttReport | null = null, shown: HTMLElement | null = null;
  const pictures = new Map<string, Promise<string | null>>();
  const load = (name: string) => { let p = pictures.get(name); if (!p) pictures.set(name, (p = get(reportUrl(page!, name)).then(r => r.data ?? null, () => null))); return p; };
  const clear = () => { shown?.remove(); shown = null; report = null; pictures.clear(); doc.querySelectorAll(`[${OURS}]`).forEach(e => e.remove()); };

  let running: Promise<number> | null = null;
  const run = async (): Promise<number> => {
    const now = pullPage(where());
    if (now?.repo !== page?.repo || now?.pr !== page?.pr) {
      clear(); page = now;
      if (!now) return 0;
      const r = await get(reportUrl(now, "report.json")).catch(() => ({}) as Awaited<ReturnType<Get>>);
      if (page !== now || !r.text) return 0; // no report, or no access: stay out of the way
      try { const v = JSON.parse(r.text) as AnttReport; if (v.version === 1 && Array.isArray(v.contracts)) report = v; } catch { /* not a report */ }
      if (!report) return 0;
      // The page mentions its newest commit in many places. If ours is in none of them, say so.
      const stale = report.head !== null && !doc.documentElement.innerHTML.includes(report.head);
      shown = panel(doc, report, load, stale); shown.setAttribute(OURS, "panel"); doc.body.append(shown);
    }
    if (!report) return 0;
    let placed = 0;
    for (const f of report.contracts) {
      const id = await diffId(f.file);
      for (const c of cardsFor(doc, f, load)) { const row = rowFor(doc, id, c.line); if (row && (putUnder(row, c.key, c.card()), true)) placed++; }
    }
    return placed;
  };
  return { look: () => (running ??= run().finally(() => { running = null; })) };
}

declare const chrome: any;
if (typeof chrome !== "undefined" && chrome.runtime?.id) {
  const app = start(document, url => chrome.runtime.sendMessage({ url }), () => location.href);
  let timer: ReturnType<typeof setTimeout> | undefined;
  const soon = () => { clearTimeout(timer); timer = setTimeout(() => void app.look(), 400); };
  // GitHub loads diffs as you scroll and changes pages without a reload.
  new MutationObserver(list => { if (list.some(m => [...m.addedNodes].some(n => n instanceof Element && !n.hasAttribute(OURS)))) soon(); }).observe(document.body, { childList: true, subtree: true });
  soon();
}
