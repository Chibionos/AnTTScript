// One report for the terminal, the pull request comment and the extension.
import type { Assumption, Outcome } from "./behavior.ts";
import { show } from "./behavior.ts";
import type { ContractResult, Range } from "./contracts.ts";
import { shotName } from "./contracts.ts";
import { comparePictures } from "./pictures.ts";
import type { Problem } from "./source.ts";

export interface LookChange {
  look: string; theme: string; width: number; line: number;
  status: "same" | "changed" | "new" | "removed" | "unstable";
  changedPixels: number; before: string | null; after: string | null; diff: string | null;
}
export interface FileReport {
  file: string;
  looks: LookChange[];
  layout: { promise: string; line: number; ok: boolean; widths: number; say: string }[];
  styles: { part: string; line: number; ok: boolean; say: string }[];
  problems: string[];
}
export interface AnttReport {
  version: 1; base: string | null; head: string | null;
  /** False means the browser part didn't run. That is never a pass. */
  browser: boolean;
  contracts: FileReport[]; behavior: Outcome[]; problems: Problem[];
  /** Facts taken as true. Everything above rests on them. */
  assumed?: Assumption[];
  broken: number; needsApproval: number; notChecked: number;
}

export const sayWidths = (r: Range[]): string => r.slice(0, 3).map(([a, b]) => (a === b ? `${a}` : `${a} to ${b}`)).join(", ") + (r.length > 3 ? ` and ${r.length - 3} more` : "") + " px";

/** Folds the results for one contract. `base` is null when the base has no such file. */
export function fileReport(head: ContractResult, base: ContractResult | null, again: ContractResult | null, save: (name: string, png: Buffer) => void): FileReport {
  const looks: LookChange[] = [], key = (s: { look: string; theme: string }) => `${s.look}/${s.theme}`;
  const old = new Map(base?.shots.map(s => [key(s), s])), redrawn = new Map(again?.shots.map(s => [key(s), s]));
  const keep = (prefix: string, s: { look: string; theme: string }, png: Buffer) => { const name = `${prefix}-${shotName(head.file, s)}`; save(name, png); return name; };
  for (const s of head.shots) {
    const b = old.get(key(s)), r = redrawn.get(key(s)), common = { look: s.look, theme: s.theme, width: s.width, line: s.line };
    old.delete(key(s));
    if (!b) { looks.push({ ...common, status: "new", changedPixels: 0, before: null, after: keep("after", s, s.png), diff: null }); continue; }
    // If the base can't be drawn the same way twice, a comparison means nothing.
    if (r && !comparePictures(b.png, r.png).same) { looks.push({ ...common, status: "unstable", changedPixels: comparePictures(b.png, r.png).changed, before: keep("before", s, b.png), after: keep("after", s, s.png), diff: null }); continue; }
    const d = comparePictures(b.png, s.png);
    looks.push(d.same ? { ...common, status: "same", changedPixels: 0, before: null, after: keep("after", s, s.png), diff: null }
      : { ...common, status: "changed", changedPixels: d.changed, before: keep("before", s, b.png), after: keep("after", s, s.png), diff: keep("diff", s, d.diff!) });
  }
  for (const b of old.values()) looks.push({ look: b.look, theme: b.theme, width: b.width, line: 1, status: "removed", changedPixels: 0, before: keep("before", b, b.png), after: null, diff: null });

  const group = <T,>(list: T[], by: (t: T) => string) => { const m = new Map<string, T[]>(); for (const t of list) { const k = by(t); m.set(k, [...(m.get(k) ?? []), t]); } return m; };
  const layout = [...group(head.layout, l => l.promise)].map(([promise, all]) => {
    const bad = all.filter(l => !l.ok), one = bad[0], sized = one && Object.entries(one.sizes).map(([p, w]) => `${p} ${w} px wide`).join(", ");
    return { promise, line: all[0]!.line, ok: !bad.length, widths: all[0]!.widths, say: one ? `breaks at ${sayWidths(one.ranges)} in "${one.look}", ${one.theme}${sized ? ` with ${sized}` : ""}${one.why ? ` (${one.why})` : ""}` : `checked at all ${all[0]!.widths.toLocaleString("en-US")} widths in ${new Set(all.map(l => l.look)).size} looks` };
  });
  const styles = [...group(head.styles, s => s.part)].map(([part, all]) => {
    const bad = all.find(s => !s.ok);
    return { part, line: all[0]!.line, ok: !bad, say: bad ? `${bad.why} in "${bad.look}", ${bad.theme}` : `exact in ${all.length === 1 ? "one drawn state" : `${all.length} drawn states and rules`}` };
  });
  return { file: head.file, looks, layout, styles, problems: head.problems };
}

/** Every contract that is here now, and every one the base had. A deleted file's pictures are all removed ones. */
export function compareAll(now: ContractResult[], before: ContractResult[], again: ContractResult[], save: (name: string, png: Buffer) => void): FileReport[] {
  const gone = before.filter(b => !now.some(n => n.file === b.file)).map((b): ContractResult => ({ file: b.file, layout: [], styles: [], shots: [], problems: [] }));
  return [...now, ...gone].map(r => fileReport(r, before.find(b => b.file === r.file) ?? null, again.find(b => b.file === r.file) ?? null, save));
}

export function finish(r: Omit<AnttReport, "version" | "broken" | "needsApproval" | "notChecked">): AnttReport {
  const broken = r.problems.length + r.behavior.filter(o => o.status === "broken").length +
    r.contracts.reduce((n, c) => n + c.problems.length + c.layout.filter(l => !l.ok).length + c.styles.filter(s => !s.ok).length + c.looks.filter(l => l.status === "unstable").length, 0);
  const needsApproval = r.base === null ? 0 : r.contracts.reduce((n, c) => n + c.looks.filter(l => l.status !== "same" && l.status !== "unstable").length, 0);
  return { version: 1, ...r, broken, needsApproval, notChecked: r.behavior.filter(o => o.status === "not checked").length + (r.browser ? 0 : 1) };
}

// Everything below comes from code under review, so it is escaped before it joins markup.
const esc = (s: unknown) => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const md = (s: unknown) => esc(s).replace(/[\\`*_{}[\]()#+\-!|~@]/g, "\\$&").replace(/\r?\n/g, " ");
const mark = (ok: boolean) => (ok ? "✅" : "❌");
const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export function headline(r: AnttReport): string {
  if (!r.browser) return r.broken ? `${count(r.broken, "promise")} broken, and the browser checks didn't run` : "The browser checks didn't run, so this isn't a pass";
  if (r.broken) return `${count(r.broken, "promise is", "promises are")} broken`;
  const left = r.behavior.filter(o => o.status === "not checked").length;
  if (left) return `${count(left, "promise")} couldn't be checked, so this isn't a pass`;
  if (r.needsApproval) return `Every promise was kept. ${count(r.needsApproval, "picture needs", "pictures need")} a person's approval`;
  if (!r.contracts.length && !r.behavior.length) return "Nothing is promised here yet, and no built-in rule has a new finding";
  return r.contracts.length ? "Every promise was kept, and no picture changed" : "Every promise was kept";
}

/** `imageUrl` turns a picture's file name into an address, or null when pictures can't be shown. */
export function comment(r: AnttReport, imageUrl: (name: string) => string | null): string {
  const pic = (name: string | null, alt: string) => { const u = name && imageUrl(name); return u ? `<img alt="${esc(alt)}" src="${esc(u)}" width="260">` : "none"; };
  const out = ["<!-- anttscript-report -->", `### AnTTScript: ${headline(r)}`, ""];
  for (const p of r.problems) out.push(`- ❌ ${md(p.file)}:${p.line} ${md(p.message)}`);
  for (const o of r.behavior.filter(o => o.status !== "checked")) out.push(`- ${o.status === "broken" ? "❌" : "⚪"} **${md(o.about)}**: ${md(o.promise)} ${o.status}. ${md(o.why ?? "")}${o.example ? ` Example: <code>${esc(show(o.example.input ?? o.example.events))}</code>` : ""}`);
  for (const c of r.contracts) {
    out.push("", `#### ${md(c.file)}`, "");
    for (const p of c.problems) out.push(`- ❌ ${md(p)}`);
    for (const l of c.layout) out.push(`- ${mark(l.ok)} **${md(l.promise)}** ${md(l.say)}`);
    for (const s of c.styles) out.push(`- ${mark(s.ok)} **${md(s.part)}** tokens: ${md(s.say)}`);
    const moved = c.looks.filter(l => l.status !== "same");
    if (moved.length) {
      out.push("", "| Look | Before | After | Difference |", "| --- | --- | --- | --- |");
      for (const l of moved) out.push(`| ${md(l.look)}, ${md(l.theme)}, ${l.width} px<br>${l.status === "changed" ? `${l.changedPixels.toLocaleString("en-US")} pixels changed` : l.status} | ${pic(l.before, `${l.look} before`)} | ${pic(l.after, `${l.look} after`)} | ${pic(l.diff, `${l.look} difference`)} |`);
    }
    const same = c.looks.length - moved.length;
    if (same) out.push("", `${count(same, "look is", "looks are")} the same, pixel for pixel.`);
  }
  const ok = r.behavior.filter(o => o.status === "checked").length;
  if (ok) out.push("", `${count(ok, "promise", "promises")} about functions and data held in every case tried. That is testing, not proof.`);
  if (r.assumed?.length) out.push("", "Taken as true, with no check:", ...r.assumed.map(a => `- ${md(a.file)}:${a.line} **${md(a.about)}**: ${md(a.reason)}`));
  if (r.needsApproval) out.push("", "A changed picture passes once someone who didn't write the change approves this pull request.");
  return out.join("\n").slice(0, 65_000);
}

export function html(r: AnttReport): string {
  const pic = (n: string | null, label: string) => (n ? `<figure><img src="${esc(n)}" alt=""><figcaption>${label}</figcaption></figure>` : "");
  const row = (ok: boolean | null, t: string) => `<li class="${ok === null ? "skip" : ok ? "ok" : "bad"}">${t}</li>`;
  return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>AnTTScript report</title><style>
:root{color-scheme:light dark}body{font:16px/1.5 system-ui;margin:0 auto;max-width:1100px;padding:24px}h1{font-size:30px;line-height:1.1}h2{margin-top:36px;overflow-wrap:anywhere}ul{list-style:none;padding:0}
li{padding:6px 0 6px 30px;position:relative;overflow-wrap:anywhere}li:before{position:absolute;left:0}.ok:before{content:"✓";color:#0a7d46}.bad:before{content:"✗";color:#d02b10}.skip:before{content:"–"}
.look{display:flex;flex-wrap:wrap;gap:16px;margin:12px 0 28px}figure{margin:0}img{max-width:100%;border:1px solid #8886}code{font-size:14px}</style>
<h1>${esc(headline(r))}</h1><ul>${r.problems.map(p => row(false, `${esc(p.file)}:${p.line} ${esc(p.message)}`)).join("")}${r.behavior.map(o => row(o.status === "not checked" ? null : o.status === "checked", `<b>${esc(o.about)}</b> ${esc(o.promise)}: ${o.status}${o.read ? " by reading the code" : `, ${count(o.cases, "case")}${o.all ? "" : " (a sample)"}`}. ${esc(o.why ?? "")}${o.example ? `<br><code>${esc(show(o.example))}</code>` : ""}`)).join("")}${(r.assumed ?? []).map(a => row(null, `<b>${esc(a.about)}</b> takes this as true: ${esc(a.reason)}`)).join("")}</ul>
${r.contracts.map(c => `<h2>${esc(c.file)}</h2><ul>${c.problems.map(p => row(false, esc(p))).join("")}${c.layout.map(l => row(l.ok, `<b>${esc(l.promise)}</b> ${esc(l.say)}`)).join("")}${c.styles.map(s => row(s.ok, `<b>${esc(s.part)}</b> tokens: ${esc(s.say)}`)).join("")}</ul>${c.looks.map(l => `<h3>${esc(l.look)}, ${esc(l.theme)}, ${l.width} px: ${l.status}</h3><div class="look">${pic(l.before, "Before")}${pic(l.after, "After")}${pic(l.diff, `${l.changedPixels} pixels differ`)}</div>`).join("")}`).join("")}</html>`;
}
