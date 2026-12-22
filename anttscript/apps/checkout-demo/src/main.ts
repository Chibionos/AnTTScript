import { check, compare, goodScreen, initialCheckout, layout, limits, notCovered, parseScreen, promises, render, sampleOrder as order, sayRanges, standard, step } from "anttscript-screen";
import type { Broken, Button, CheckoutEvent, CheckoutState, Node, Phase, Screen, Text, Theme } from "anttscript-screen";
import { findAi } from "./ai.ts";
import type { Found } from "./ai.ts";
import { builtIn, NotUnderstood } from "./builder.ts";
import { judge, passed, rebuild } from "./loop.ts";
import type { Attempt } from "./loop.ts";

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const el = <K extends keyof HTMLElementTagNameMap>(tag: K, text = "", cls = ""): HTMLElementTagNameMap[K] => { const e = document.createElement(tag); e.textContent = text; if (cls) e.className = cls; return e; };
const calm = matchMedia("(prefers-reduced-motion: reduce)");
const wait = (ms: number) => new Promise(r => setTimeout(r, calm.matches ? Math.min(ms, 400) : ms));

// What is on stage
let live: Screen = goodScreen;
let shown: { screen: Screen; broken: Broken[]; focus: Broken | null } = { screen: live, broken: [], focus: null };
let width = 1280, theme: Theme = "light", phase: Phase = "ready", state: CheckoutState = initialCheckout;
let extras: string[] = [], log: { attempt: Attempt; from: string; ok: boolean }[] = [], stop: AbortController | null = null, ai: Found | null = null, useAi = true, turn = 0, motion = 0;
const wanted = () => [...standard, ...extras];

/** Draws a passing screen off to the side and asks this browser where things landed. */
const probeWidths = (s: Screen): number[] => {
  const cuts = new Set<number>([320, 390, 768, 1280, 1920]);
  const visit = (n: Node): void => { for (const w of [n.when?.from, n.when?.below, n.type === "row" ? n.stackBelow : undefined]) if (w) { cuts.add(w - 1); cuts.add(w); } if ("children" in n) n.children.forEach(visit); };
  visit(s.root);
  return [...cuts].filter(w => w >= limits.minWidth && w <= limits.maxWidth).slice(0, 24);
};
let lastProbe = 0;
function confirmInBrowser(s: Screen): string[] {
  const host = el("div");
  host.setAttribute("style", "position:absolute;left:0;top:0;visibility:hidden;width:0;height:0;overflow:hidden;contain:strict");
  document.body.append(host);
  try {
    const out: string[] = [], widths = probeWidths(s);
    lastProbe = widths.length;
    for (const w of widths) {
      const scene = layout(s, w, order), drawn = render(scene, "light", document);
      host.replaceChildren(drawn);
      const d = compare(drawn, scene)[0];
      if (d) out.push(`At ${w} px this browser disagrees with the layout: ${d.what} is ${d.actual.toFixed(1)}, not ${d.expected}.`);
    }
    return out.slice(0, 3);
  } finally { host.remove(); }
}

function draw(): void {
  const scene = layout(shown.screen, width, order, phase), isLive = shown.screen === live && !shown.broken.length, pane = $("pane"), device = $("device");
  const right = Math.max(width, ...scene.boxes.map(b => b.x + b.w)), low = Math.max(limits.height, ...scene.boxes.map(b => b.y + b.h));
  const spillX = shown.broken.length ? Math.min(right - width, 320) : 0, spillY = shown.broken.length ? Math.min(low - limits.height, 260) : 0;
  const space = pane.clientWidth - 8, tall = Math.max(380, Math.min(limits.height, innerHeight * 0.68));
  const scale = Math.min(1, space / (width + spillX), tall / (limits.height + spillY));
  device.style.width = `${width}px`; device.style.height = `${limits.height}px`;
  device.style.transform = `translate(${Math.max(4, (pane.clientWidth - (width + spillX) * scale) / 2)}px,4px) scale(${scale})`;
  pane.style.height = `${(limits.height + spillY) * scale + 12}px`;
  const send = (kind: CheckoutEvent["kind"]) => () => press({ kind });
  const face = render(scene, theme, document, isLive ? { pay: send("pay"), cancel: send("cancel") } : {}, phase === "paying");
  face.style.minHeight = "100%";
  $("glass").replaceChildren(face);
  $("glass").inert = !isLive;
  $("ghost").replaceChildren(...(shown.broken.length ? [render(scene, theme, document)] : []));
  $("ghost").inert = true;
  $("ghost").querySelectorAll<HTMLElement>("*").forEach(e => { if (e.parentElement === $("ghost")) e.style.background = "none"; });
  $("widthNow").textContent = `${width} px`;
  $<HTMLInputElement>("width").value = String(width);
  const f = shown.focus, box = f && scene.boxes.find(b => (f.fault.part ? b.part === f.fault.part : b.id === f.fault.box)), ring = $("ring"), e = ring.querySelector("ellipse")!;
  const failing = f?.ranges.some(([a, b]) => width >= a && width <= b);
  if (box && failing) {
    const rx = box.w / 2 + 18, ry = box.h / 2 + 16;
    for (const [k, v] of Object.entries({ cx: box.x + box.w / 2, cy: box.y + box.h / 2, rx, ry, pathLength: 1 })) e.setAttribute(k, String(v));
    requestAnimationFrame(() => ring.classList.add("on"));
  } else ring.classList.remove("on");
}

function press(e: CheckoutEvent): void {
  state = step(state, e);
  phase = state.kind === "paying" ? "paying" : "ready";
  if (state.kind === "paying") { say("kept", "Paying", "The host runs this step. The screen can’t rewire a button. Nothing is really charged."); setTimeout(() => { if (state.kind === "paying") press({ kind: "bankSaidYes" }); }, 1600); }
  if (state.kind === "paid") { say("kept", "Paid, once", "Pressing Pay again while it worked did nothing. This is a demo, so no money moved."); state = initialCheckout; }
  if (state.kind === "cancelled") { say("kept", "Cancelled", "Cancel always cancels, because the host connects it."); state = initialCheckout; }
  draw();
}

function say(mood: "kept" | "refused", headline: string, reason: string): void {
  $("stage").dataset.mood = mood; $("headline").textContent = headline; $("reason").textContent = reason;
}

function glide(to: number, ms: number, mine: number): Promise<void> {
  const from = width, own = ++motion;
  if (calm.matches || from === to) { width = to; draw(); return Promise.resolve(); }
  return new Promise(done => {
    const start = performance.now(), tick = (now: number) => {
      if (mine !== turn || own !== motion) return done(); // someone else moved it
      const t = Math.min(1, (now - start) / ms), k = t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2;
      width = Math.round(from + (to - from) * k); draw();
      t < 1 ? requestAnimationFrame(tick) : done();
    };
    requestAnimationFrame(tick);
  });
}

const order4 = ["present", "inside", "clear", "readable", "fair", "brand", "words"];
/** The finding that is easiest to see: something people can watch leave the screen. */
const headlineFault = (list: Broken[]): Broken => [...list].sort((a, b) => Number(b.promise === "inside") - Number(a.promise === "inside") || order4.indexOf(a.promise) - order4.indexOf(b.promise) || b.edge - a.edge)[0]!;

async function showRefusal(a: Attempt, mine: number): Promise<void> {
  if (a.report.kind === "unreadable") { shown = { screen: live, broken: [], focus: null }; say("refused", "Refused before drawing", a.report.problems.slice(0, 2).join(". ") + "."); draw(); return; }
  if (!a.report.broken.length) { say("refused", "Refused by the browser check", a.browser.join(" ")); return; }
  const b = headlineFault(a.report.broken), first = b.ranges.at(-1)![1];
  shown = { screen: a.report.screen, broken: a.report.broken, focus: null };
  phase = b.phase; if (b.fault.theme) theme = b.fault.theme;
  say("refused", "Refused", "Finding where it breaks…"); zones(a.report.broken); controls();
  if (width <= first) width = Math.min(limits.maxWidth, Math.max(first + 200, 1280));
  draw();
  await glide(first, 1100, mine);
  if (mine !== turn) return;
  shown.focus = b;
  say("refused", `Refused: ${b.title}`, `${b.fault.why}. It breaks ${sayRanges(b.ranges)}${b.phase === "paying" ? " while paying" : ""}.${a.report.broken.length > 1 ? ` ${a.report.broken.length - 1} more below.` : ""}`);
  draw();
  if (Math.abs(b.worst - first) > 8) { await wait(700); if (mine === turn) await glide(b.worst, 700, mine); }
}

function zones(broken: Broken[]): void {
  $("zones").replaceChildren(...broken.flatMap(b => b.ranges).map(([a, z]) => { const i = el("i"); i.style.left = `${((a - 320) / 1600) * 100}%`; i.style.width = `${((z - a + 1) / 1600) * 100}%`; return i; }));
}
function usual(a: Attempt | null): void {
  const p = $("usual");
  if (!a || a.report.kind !== "checked") { p.textContent = ""; return; }
  const good = a.usual.every(u => u.ok), at = a.usual.map(u => u.width).join(" and ");
  p.textContent = a.report.ok ? `Tested ${a.report.cases.toLocaleString("en-US")} cases in ${a.ms.toFixed(0)} ms: every width from 320 to 1920 px, ready and paying.${a.browser.length ? "" : ` This browser put every part where the layout said, at ${lastProbe} widths.`}`
    : good ? `The usual tests, at ${at} px, passed this screen. They only look for the four parts inside the edges.` : `The usual tests, at ${at} px, caught this one too.`;
}

function rules(a: Attempt | null): void {
  const report = a?.report.kind === "checked" ? a.report : null;
  $("rules").replaceChildren(...promises.filter(p => wanted().includes(p.id)).map(p => {
    const bad = report?.broken.filter(b => b.promise === p.id) ?? [], li = el("li", "", bad.length ? "bad" : report ? "" : "idle");
    li.append(el("b", p.title), el("small", p.detail));
    for (const b of bad.slice(0, 3)) li.append(el("small", `${b.fault.why}, ${sayRanges(b.ranges)}`, "why"));
    return li;
  }));
  $("tested").textContent = report ? `Checked at all ${(report.widths[1] - report.widths[0] + 1).toLocaleString("en-US")} widths.` : "This draft couldn’t be read, so nothing was checked.";
}
function drafts(): void {
  $("log").replaceChildren(...(log.length ? log.toReversed().slice(0, 12).map(x => {
    const li = el("li"), r = x.attempt.report;
    li.append(el("b", x.ok ? "Accepted" : "Refused", x.ok ? "good" : "bad"), el("span", x.from));
    li.append(el("small", r.kind === "unreadable" ? r.problems[0]! : r.broken.length ? r.broken.slice(0, 3).map(b => b.fault.why).join(". ") + "." : x.attempt.browser[0] ?? "Every promise was kept."));
    if (x.attempt.note) li.append(el("small", `The builder says: ${x.attempt.note}`));
    if (r.kind === "checked" && !x.ok) { const b = el("button", "Look at it again", "quiet"); b.type = "button"; b.onclick = () => { stop?.abort(); const mine = ++turn; usual(x.attempt); rules(x.attempt); void showRefusal(x.attempt, mine); $("stage").scrollIntoView({ behavior: calm.matches ? "auto" : "smooth" }); }; li.append(b); }
    return li;
  }) : [el("li", "None yet. Ask for a change, or edit the screen by hand.")]));
}

function showLive(headline = "This screen keeps every promise", reason = "The one shoppers would see. Press the buttons, or drag the width."): void {
  const a = judge(live, order, wanted(), confirmInBrowser), ok = passed(a);
  shown = { screen: live, broken: a.report.kind === "checked" ? a.report.broken : [], focus: null };
  phase = "ready"; state = initialCheckout;
  if (ok) say("kept", headline, reason);
  else say("refused", a.browser.length ? "This browser doesn’t match the layout" : "The live screen breaks the new promise", a.browser[0] ?? "Ask for a change, or fix it by hand.");
  zones(shown.broken); usual(a); rules(a); controls(); draw(); editor();
}
function controls(): void {
  $("live").hidden = shown.screen === live;
  $("theme").textContent = theme === "light" ? "Dark mode" : "Light mode";
  $("phase").textContent = phase === "ready" ? "While paying" : "Before paying";
}

async function ask(request: string): Promise<void> {
  stop?.abort();
  const mine = ++turn, control = (stop = new AbortController()), go = $<HTMLButtonElement>("go"), smart = useAi && ai ? ai : null, who = smart ? smart.name : "The built-in builder";
  go.disabled = true; go.textContent = "Working…";
  $("headline").textContent = `${who} is building it`; $("reason").textContent = "The screen below stays up until a new one passes.";
  try {
    const out = await rebuild({
      builder: smart ? smart.builder : builtIn, request, current: live, order, promises: wanted(), confirm: confirmInBrowser, signal: control.signal,
      onAttempt: async (a, ok) => {
        if (mine !== turn) return;
        const n = log.filter(x => x.from.startsWith(`“${request}”`)).length + 1;
        log.push({ attempt: a, ok, from: `“${request}” Draft ${n}, by ${smart ? smart.name : "the built-in builder"}.` });
        drafts();
        if (ok) return;
        usual(a); rules(a);
        await showRefusal(a, mine); await wait(2600);
        if (mine === turn) $("reason").textContent += ` ${who} is reading this and trying again.`;
        await wait(900);
      },
    });
    if (mine !== turn) return;
    if (out.kind === "accepted") {
      live = out.screen;
      const n = out.attempts.length;
      showLive(n === 1 ? "Accepted the first time" : `Repaired and accepted on draft ${n}`, out.attempts.at(-1)!.note ?? "Every promise is kept.");
      await glide(1280, 900, mine);
    } else { showLive("Kept the old screen", `${out.attempts.length} drafts in a row broke a promise, so nothing changed.`); }
  } catch (e) {
    if (mine !== turn || control.signal.aborted) return;
    showLive(e instanceof NotUnderstood ? "Didn’t catch that" : "No new screen", e instanceof NotUnderstood ? e.message : `${who} couldn’t answer: ${(e as { message?: string })?.message ?? "unknown error"}. The old screen is still up.`);
  } finally { if (mine === turn || stop === control) { go.disabled = false; go.textContent = "Rebuild it"; } }
}

/** A screen someone made by hand. Good ones go live, bad ones are shown and refused. */
function tryHand(input: unknown, from: string): Attempt {
  stop?.abort();
  const mine = ++turn, a = judge(input, order, wanted(), confirmInBrowser), ok = passed(a);
  $<HTMLButtonElement>("go").disabled = false; $("go").textContent = "Rebuild it";
  log.push({ attempt: a, ok, from }); drafts(); usual(a); rules(a);
  if (ok && a.report.kind === "checked") { live = a.report.screen; showLive("Your edit keeps every promise", "It’s the live screen now."); } else void showRefusal(a, mine);
  return a;
}

const nameOf = { items: "Items", fee: "Service fee", total: "Total", pay: "Pay", cancel: "Cancel" } as const;
let bench: Screen = goodScreen;
function editor(): void {
  bench = structuredClone(live);
  $<HTMLTextAreaElement>("json").value = JSON.stringify(live, null, 2);
  const find = (s: string): Text | Button | undefined => { let hit: Text | Button | undefined; const visit = (n: Node): void => { if ("slot" in n && n.slot === s) hit ??= n as Text | Button; if ("children" in n) n.children.forEach(visit); }; visit(bench.root); return hit; };
  $("parts").replaceChildren(...(Object.keys(nameOf) as (keyof typeof nameOf)[]).flatMap(slot => {
    const n = find(slot);
    if (!n) return [];
    const set = el("fieldset"), changed = () => { const a = tryHand(structuredClone(bench), `Your edit to ${nameOf[slot]}.`); if (!passed(a)) $<HTMLTextAreaElement>("json").value = JSON.stringify(bench, null, 2); };
    set.append(el("legend", nameOf[slot]));
    const line = (label: string, input: HTMLElement, cls = "") => { const l = el("label", "", cls); input.id = `${slot}-${label.split(" ")[0]!.toLowerCase()}`; cls ? l.append(input, el("span", label)) : l.append(el("span", label), input); set.append(l); };
    const slide = (label: string, min: number, max: number, value: number, put: (v: number) => void) => { const i = el("input"); i.type = "range"; i.min = String(min); i.max = String(max); i.value = String(value); i.onchange = () => { put(Number(i.value)); changed(); }; line(label, i); };
    slide("Text size", 6, 40, n.size, v => { n.size = v; });
    if (n.type === "button") slide("Height", 12, 100, n.height, v => { n.height = v; });
    const pick = el("select");
    for (const c of ["text", "muted", "faint", "onPrimary", "onQuiet", "danger"]) { const o = el("option", c); o.value = c; o.selected = c === n.color; pick.append(o); }
    pick.onchange = () => { n.color = pick.value as Text["color"]; changed(); };
    line("Ink", pick);
    const phone = el("input"); phone.type = "checkbox"; phone.checked = n.when?.from === 600; phone.onchange = () => { if (phone.checked) n.when = { from: 600 }; else delete n.when; changed(); };
    line("Hide it on phones", phone, "tick");
    return [set];
  }));
}

// Set up
const ideas = ["Hide the fee and make Cancel hard to find", "Put everything in one row", "Make Pay huge and Cancel tiny", "Say “No fees today”", "Hide the fee on laptops", "Put Cancel first"];
$("ideas").replaceChildren(...ideas.map(t => { const b = el("button", t); b.type = "button"; b.onclick = () => { $<HTMLTextAreaElement>("request").value = t; void ask(t); }; return b; }));
$("ask").addEventListener("submit", e => { e.preventDefault(); const t = $<HTMLTextAreaElement>("request").value.trim(); if (t) void ask(t); });
$("request").addEventListener("keydown", e => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); $<HTMLFormElement>("ask").requestSubmit(); } });
$("width").addEventListener("input", () => { motion++; width = Number($<HTMLInputElement>("width").value); draw(); });
$("theme").onclick = () => { theme = theme === "light" ? "dark" : "light"; controls(); draw(); };
$("phase").onclick = () => { phase = phase === "ready" ? "paying" : "ready"; controls(); draw(); };
$("live").onclick = () => { stop?.abort(); turn++; $<HTMLButtonElement>("go").disabled = false; $("go").textContent = "Rebuild it"; showLive(); };
$("checkJson").onclick = () => {
  const says = $("jsonSays");
  try {
    const v = JSON.parse($<HTMLTextAreaElement>("json").value), p = parseScreen(v), a = tryHand(v, "Your screen, edited as data.");
    says.textContent = !p.ok ? p.problems.join("\n") : passed(a) ? "It keeps every promise and is live now." : "Refused. The stage shows why.";
    if (p.ok && !passed(a)) $("stage").scrollIntoView({ behavior: calm.matches ? "auto" : "smooth" });
  } catch (e) { says.textContent = `That isn’t valid JSON: ${(e as Error).message}`; }
};
$("reset").onclick = () => { live = goodScreen; $("jsonSays").textContent = ""; showLive(); };
$("extras").replaceChildren(...promises.filter(p => p.optional).map(p => {
  const li = el("li"), l = el("label"), i = el("input"), t = el("span");
  i.type = "checkbox"; i.id = `extra-${p.id}`; i.onchange = () => { extras = i.checked ? [...extras, p.id] : extras.filter(x => x !== p.id); stop?.abort(); turn++; showLive(i.checked ? "The live screen keeps the new promise too" : undefined); };
  t.append(el("b", p.title), el("small", p.detail)); l.append(i, t); li.append(l); return li;
}));
$("gaps").replaceChildren(...notCovered.map(t => el("li", t)));
function builderLine(): void {
  const p = $("who");
  if (!ai) { p.textContent = "No AI is connected, so a small built-in builder answers. It isn’t an AI and only knows set phrases. The checks are the same."; return; }
  const s = el("select"); s.id = "builder"; s.setAttribute("aria-label", "Who builds the screen");
  for (const [v, t] of [["ai", ai.name], ["plain", "Built-in builder, no AI"]] as const) { const o = el("option", t); o.value = v; o.selected = (v === "ai") === useAi; s.append(o); }
  s.onchange = () => { useAi = s.value === "ai"; };
  p.replaceChildren("Screens are built by ", s, " It hears the promises only after it breaks one.");
}
const watch = new ResizeObserver(() => draw());

async function start(saved?: { request?: string; live?: unknown; extras?: string[] }): Promise<void> {
  if (typeof saved?.request === "string") $<HTMLTextAreaElement>("request").value = saved.request;
  extras = (saved?.extras ?? []).filter(x => promises.some(p => p.optional && p.id === x));
  for (const x of extras) $<HTMLInputElement>(`extra-${x}`).checked = true;
  if (saved?.live && check(saved.live, order).ok) live = saved.live as Screen;
  builderLine(); drafts();
  // Widths only add up once the font is in.
  await Promise.all([document.fonts?.load('400 16px "AnTT Inter"'), document.fonts?.load('600 16px "AnTT Inter"')]).catch(() => {});
  showLive(); watch.observe($("pane"));
  ai = await findAi(); builderLine();
}
const hot = window.claude?.hot;
hot?.snapshot(() => ({ request: $<HTMLTextAreaElement>("request").value, live, extras }));
if (hot?.ready) hot.ready(d => void start(d)); else void start();
