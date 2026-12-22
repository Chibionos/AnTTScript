// Draws report results. Every word in a report comes from code under review,
// so it is only ever set as text.
import type { AnttReport, FileReport, LookChange } from "anttscript-checker";

export type LoadPicture = (name: string) => Promise<string | null>;
const css = `:host{all:initial}*{box-sizing:border-box}
.card,.panel{--ink:#1f2328;--bg:#fff;--soft:#59636e;--line:#d1d9e0;--good:#1a7f37;--bad:#c4320a;--wait:#8a5a00;color:var(--ink);background:var(--bg);font:14px/1.45 system-ui,sans-serif}
@media(prefers-color-scheme:dark){.card,.panel{--ink:#f0f6fc;--bg:#0d1117;--soft:#9198a1;--line:#3d444d;--good:#3fb950;--bad:#ff8a65;--wait:#e3b341}}
.card{border:1px solid var(--line);border-left:4px solid var(--soft);border-radius:6px;margin:8px 12px;padding:10px 14px;max-width:980px;white-space:normal}
.good{border-left-color:var(--good)}.bad{border-left-color:var(--bad)}.wait{border-left-color:var(--wait)}
b{font-weight:600}.s{color:var(--soft)}.t-good{color:var(--good)}.t-bad{color:var(--bad)}.t-wait{color:var(--wait)}
.pics{display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:12px;margin-top:10px}figure{margin:0;min-width:0}figcaption{color:var(--soft);margin-bottom:4px}
img{display:block;max-width:100%;border:1px solid var(--line);background:#fff}
.swipe{position:relative;width:fit-content;max-width:100%}.swipe img+img{position:absolute;inset:0}.swipe input{width:100%;margin:8px 0 0}
button{font:600 14px/1 system-ui;color:inherit;background:transparent;border:1px solid var(--line);border-radius:6px;padding:9px 12px;cursor:pointer;margin-top:10px}button:focus-visible,summary:focus-visible{outline:2px solid #2f6feb;outline-offset:2px}
.panel{position:fixed;right:16px;bottom:16px;z-index:90;width:min(460px,calc(100vw - 32px));max-height:min(70vh,720px);overflow:auto;border:1px solid var(--line);border-radius:10px;box-shadow:0 8px 28px #0003}
summary{cursor:pointer;padding:12px 16px;font-weight:600;position:sticky;top:0;background:var(--bg)}.panel .in{padding:0 4px 10px}.panel .card{margin:8px}h3{font-size:14px;margin:14px 12px 4px;overflow-wrap:anywhere}`;

const make = (doc: Document) => <K extends keyof HTMLElementTagNameMap>(tag: K, text = "", cls = "") => { const e = doc.createElement(tag); e.textContent = text; if (cls) e.className = cls; return e; };
function shell(doc: Document, cls: string): { host: HTMLElement; box: HTMLElement } {
  const host = doc.createElement("div"), root = host.attachShadow({ mode: "open" }), style = doc.createElement("style"), box = doc.createElement("div");
  style.textContent = css; box.className = cls; root.append(style, box);
  return { host, box };
}

const words = { same: "Same as before, pixel for pixel", changed: "Changed", new: "New", removed: "Removed", unstable: "Can't be drawn the same way twice" } as const;
export function lookCard(doc: Document, l: LookChange, load: LoadPicture): HTMLElement {
  const el = make(doc), tone = l.status === "same" ? "good" : l.status === "unstable" ? "bad" : "wait", { host, box } = shell(doc, `card ${tone}`);
  const head = el("div");
  head.append(el("b", l.look), el("span", ` ${l.theme}, ${l.width} px. `, "s"), el("span", words[l.status] + (l.changedPixels ? `, ${l.changedPixels.toLocaleString("en-US")} pixels` : ""), `t-${tone}`));
  box.append(head);
  const show = async () => {
    const pics = el("div", "", "pics"), [before, after, diff] = await Promise.all([l.before, l.after, l.diff].map(n => (n ? load(n) : null)));
    const add = (label: string, src: string | null | undefined, name: string | null) => { if (!name) return; const f = el("figure"); f.append(el("figcaption", label)); if (src) { const i = el("img"); i.src = src; i.alt = `${l.look}, ${label.toLowerCase()}`; f.append(i); } else f.append(el("span", "This picture didn't load.", "s")); pics.append(f); };
    add("Before", before, l.before); add("After", after, l.after); add("Difference", diff, l.diff);
    box.append(pics);
    if (before && after) {
      const b = el("button", "Swipe between them"); b.type = "button";
      b.onclick = () => {
        const w = el("div", "", "swipe"), a = el("img"), z = el("img"), r = el("input");
        a.src = before; a.alt = "Before"; z.src = after; z.alt = "After"; r.type = "range"; r.min = "0"; r.max = "100"; r.value = "50"; r.setAttribute("aria-label", "How much of the new picture to show");
        const move = () => { z.style.clipPath = `inset(0 0 0 ${100 - Number(r.value)}%)`; };
        r.oninput = move; move(); w.append(a, z); pics.replaceChildren(w); w.after(r); b.remove();
      };
      box.append(b);
    }
  };
  // An unchanged look stays small until someone asks for it.
  if (l.status === "same") { const b = el("button", "Show it"); b.type = "button"; b.onclick = () => { b.remove(); void show(); }; box.append(b); } else void show();
  return host;
}
export function resultCard(doc: Document, name: string, ok: boolean, say: string): HTMLElement {
  const el = make(doc), { host, box } = shell(doc, `card ${ok ? "good" : "bad"}`);
  box.append(el("b", name), el("span", ok ? " Kept: " : " Broken: ", ok ? "t-good" : "t-bad"), el("span", say));
  return host;
}

export interface Placed { key: string; line: number; card: () => HTMLElement }
/** Every card for one contract, with the line it belongs under. */
export function cardsFor(doc: Document, f: FileReport, load: LoadPicture): Placed[] {
  return [
    ...f.looks.filter(l => l.status !== "removed").map(l => ({ key: `look:${l.look}/${l.theme}`, line: l.line, card: () => lookCard(doc, l, load) })),
    ...f.styles.map(s => ({ key: `style:${s.part}`, line: s.line, card: () => resultCard(doc, `${s.part} tokens`, s.ok, s.say) })),
    ...f.layout.map(l => ({ key: `layout:${l.promise}`, line: l.line, card: () => resultCard(doc, l.promise, l.ok, l.say) })),
  ];
}
export const title = (r: AnttReport): string =>
  r.broken ? `AnTTScript: ${r.broken} broken` : !r.browser ? "AnTTScript: the browser checks didn't run" : r.needsApproval ? `AnTTScript: ${r.needsApproval} ${r.needsApproval === 1 ? "picture needs" : "pictures need"} approval` : "AnTTScript: every promise kept";

/** The whole report, for when a contract isn't in the diff or GitHub's page has changed. */
export function panel(doc: Document, r: AnttReport, load: LoadPicture, stale: boolean): HTMLElement {
  const el = make(doc), { host, box } = shell(doc, "panel"), d = el("details"), inside = el("div", "", "in");
  d.append(el("summary", stale ? "AnTTScript: report is for an older commit" : title(r)), inside); box.append(d);
  let drawn = false;
  d.addEventListener("toggle", () => {
    if (drawn || !d.open) return;
    drawn = true;
    for (const p of r.problems) inside.append(resultCard(doc, `${p.file}:${p.line}`, false, p.message));
    for (const o of r.behavior) if (o.status !== "checked") inside.append(resultCard(doc, `${o.about}: ${o.promise}`, false, `${o.status}. ${o.why ?? ""}`));
    for (const f of r.contracts) {
      inside.append(el("h3", f.file));
      for (const p of f.problems) inside.append(resultCard(doc, "Problem", false, p));
      for (const l of f.looks.filter(l => l.status === "removed")) inside.append(lookCard(doc, l, load));
      for (const c of cardsFor(doc, f, load)) inside.append(c.card());
    }
    inside.append(el("p", "To approve changed pictures, approve the pull request. This extension only reads.", "s"));
  });
  return host;
}
