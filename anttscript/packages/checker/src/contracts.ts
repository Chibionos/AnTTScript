// Checks contracts in a real browser: exact styles, every width, and pictures.
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, join, relative, resolve } from "node:path";
import * as esbuild from "esbuild";
import type { Frame, Page, Route } from "playwright";
import ts from "ts-ast";
import { defaultMeasures, measure } from "./measure.ts";
import type { Drawn, Measured, Measures } from "./measure.ts";
import { browserFile, cssPath, fontFile, here, packagesNearby } from "./paths.ts";
import { actions, publicSettings, webParts } from "./load.ts";
import { comparePictures } from "./pictures.ts";
import { lineOf, parse } from "./source.ts";

export type Range = [number, number];
export interface LayoutResult { promise: string; line: number; look: string; theme: string; ok: boolean; ranges: Range[]; widths: number; sizes: Record<string, number>; why?: string }
export interface StyleResult { part: string; line: number; ok: boolean; look: string; theme: string; why?: string }
export interface Shot { look: string; theme: string; width: number; line: number; png: Buffer }
export interface MeasuredResult extends Measured { look: string; theme: string }
export interface ContractResult { file: string; layout: LayoutResult[]; styles: StyleResult[]; shots: Shot[]; problems: string[]; measured?: MeasuredResult[]; /** The browser that ran it. */ browser?: string }

export function findContracts(dir: string): string[] {
  const out: string[] = [];
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    if (e.name === "node_modules" || e.name.startsWith(".") || e.name === "dist") continue;
    const p = join(dir, e.name);
    if (e.isDirectory()) out.push(...findContracts(p));
    else if (/\.contract\.tsx?$/.test(e.name)) out.push(p);
  }
  return out.sort();
}

/** Where each look, style and layout rule is written, so results can sit beside the code. */
export function contractLines(file: string): Record<"looks" | "styles" | "layout" | "browser" | "taste", Record<string, number>> {
  const sf = parse(file, readFileSync(file, "utf8")), out = { looks: {}, styles: {}, layout: {}, browser: {}, taste: {} } as Record<string, Record<string, number>>;
  const visit = (n: ts.Node): void => {
    if (ts.isPropertyAssignment(n) && ts.isObjectLiteralExpression(n.initializer)) {
      if (n.name.getText(sf) === "browser") out.browser!.at ??= lineOf(sf, n);
      const name = n.name.getText(sf), list = name === "promises" ? "layout" : name === "looks" || name === "styles" || name === "taste" ? name : null;
      if (list) for (const p of n.initializer.properties) if (p.name) out[list]![ts.isStringLiteral(p.name) ? p.name.text : p.name.getText(sf)] = lineOf(sf, p);
    }
    ts.forEachChild(n, visit);
  };
  visit(sf);
  return out as any;
}

export async function bundleFrame(contracts: string[], root: string): Promise<string> {
  const entry = `${contracts.map((c, i) => `import c${i} from ${JSON.stringify(resolve(c))};`).join("\n")}
globalThis.__ANTT_CONTRACTS__ = { ${contracts.map((c, i) => `${JSON.stringify(relative(root, c))}: c${i}`).join(", ")} };
await import(${JSON.stringify(browserFile("frame"))});`;
  const built = await esbuild.build({
    stdin: { contents: entry, resolveDir: here, loader: "ts" }, bundle: true, format: "esm", write: false, jsx: "automatic", logLevel: "silent",
    define: { ...(contracts[0] ? publicSettings(resolve(contracts[0])) : {}), "process.env.NODE_ENV": '"production"' }, conditions: ["browser"],
    nodePaths: packagesNearby(), loader: { ".css": "empty" }, plugins: [webParts(resolve(root)), actions(resolve(root))],
  });
  return built.outputFiles[0]!.text;
}
async function bundleSweep(): Promise<string> {
  return (await esbuild.build({ entryPoints: [browserFile("sweep")], bundle: true, format: "iife", write: false, logLevel: "silent" })).outputFiles[0]!.text;
}

export function defaultCss(): string {
  const font = (w: number) => `@font-face{font-family:"AnTT Inter";font-weight:${w};src:url(data:font/woff2;base64,${readFileSync(fontFile(w)).toString("base64")}) format("woff2")}`;
  return font(400) + font(600) + readFileSync(cssPath, "utf8") +
    `html,body{margin:0}body{font-family:"AnTT Inter",sans-serif}*,*::before,*::after{animation:none!important;transition:none!important;caret-color:transparent!important}`;
}

export interface CheckOptions { root?: string; css?: string; shots?: boolean; layout?: boolean; measures?: Measures | false; only?: { look?: string } }

/** Draws one look in one theme, with the pointer and the focus where the look wants them. */
async function draw(page: Page, inner: Page | Frame, file: string, look: string, theme: string, l: { hover?: string; focus?: string }): Promise<void> {
  await page.mouse.move((page.viewportSize()?.width ?? 1) - 1, 899);
  await inner.evaluate(([f, n, t]) => (window as any).antt.mount(f, n, t), [file, look, theme]);
  if (l.hover) await inner.hover(`[data-part="${l.hover}"]`, { timeout: 2000 });
  if (l.focus) await inner.focus(`[data-part="${l.focus}"]`, { timeout: 2000 });
}

/** Moves a finger sideways from the middle of a part. True when the browser cancels it to scroll instead. */
async function dragByTouch(page: Page, part: string): Promise<boolean> {
  const at = page.locator(`[data-part="${part}"]`).first(), box = await at.boundingBox();
  if (!box) return true;
  await at.evaluate(el => { (window as any).anttCanceled = false; el.addEventListener("pointercancel", () => { (window as any).anttCanceled = true; }); });
  const touch = await page.context().newCDPSession(page), y = box.y + box.height / 2, x = box.x + box.width / 2;
  await touch.send("Emulation.setTouchEmulationEnabled", { enabled: true });
  await touch.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
  for (let i = 1; i <= 12; i++) await touch.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: x + i * 6, y }] });
  await touch.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await touch.send("Emulation.setTouchEmulationEnabled", { enabled: false });
  await touch.detach();
  return page.evaluate("window.anttCanceled") as Promise<boolean>;
}
/** Compares pictures with and without a part, so it sees the pixels that were drawn and not the numbers in the layout. */
async function offCenter(page: Page, part: string, within: string): Promise<string | null> {
  const outer = page.locator(`[data-part="${within}"]`).first(), inner = page.locator(`[data-part="${part}"]`).first();
  const seen = await outer.screenshot({ animations: "disabled" });
  await inner.evaluate(el => { (el as HTMLElement).style.setProperty("visibility", "hidden", "important"); });
  const gone = await outer.screenshot({ animations: "disabled" });
  await inner.evaluate(el => { (el as HTMLElement).style.removeProperty("visibility"); });
  const box = comparePictures(gone, seen).box;
  if (!box) return "it draws nothing";
  const across = box.left - box.right, down = box.top - box.bottom;
  return Math.abs(across) > 1 || Math.abs(down) > 1 ? `it is ${Math.abs(across) / 2} pixels off from side to side, and ${Math.abs(down) / 2} from top to bottom` : null;
}

/** Needs Playwright's Chromium. Says so when it is missing, and never passes without it. */
export async function checkContracts(files: string[], options: CheckOptions = {}): Promise<ContractResult[]> {
  const root = options.root ?? process.cwd();
  if (!files.length) return [];
  const { chromium } = await import("playwright");
  const [frameJs, sweepJs] = await Promise.all([bundleFrame(files, root), bundleSweep()]);
  const css = defaultCss() + (options.css ?? "");
  const html = (body: string) => `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width">${body}`;
  const pages: Record<string, { body: string; type: string }> = {
    "/": { type: "text/html", body: html(`<style>html,body{margin:0}iframe{border:0;height:900px;width:320px;display:block}</style><iframe src="/frame"></iframe><script>${sweepJs}</script>`) },
    "/frame": { type: "text/html", body: html(`<style>${css}</style><body><script type="module" src="/frame.js"></script></body>`) },
    "/frame.js": { type: "text/javascript", body: frameJs },
  };
  const browser = await chromium.launch();
  try {
    // One device, one clock, no network and no motion, so a redraw is identical.
    const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 1, reducedMotion: "reduce", locale: "en-US", timezoneId: "UTC", colorScheme: "light" });
    const serve = (r: Route) => {
      const u = new URL(r.request().url()), page = u.host === "antt.test" ? pages[u.pathname] : undefined;
      return page ? r.fulfill({ contentType: page.type, body: page.body }) : r.abort();
    };
    await context.route("**/*", serve);
    await context.addInitScript(() => {
      let s = 1; Math.random = () => ((s = (s * 48271) % 2147483647) / 2147483647);
      const now = Date.UTC(2026, 0, 1), RealDate = Date;
      globalThis.Date = class extends RealDate { constructor(...a: any[]) { super(...((a.length ? a : [now]) as [any])); } static override now() { return now; } } as DateConstructor;
    });
    const outer = await context.newPage(), flat = await context.newPage(), errors: string[] = [];
    flat.on("pageerror", e => errors.push(e.message));
    await outer.goto("http://antt.test/"); await flat.goto("http://antt.test/frame");
    const frame = outer.frames().find(f => f.url().endsWith("/frame"))!;
    for (const p of [frame, flat]) { await p.waitForFunction("window.antt"); await p.evaluate("Promise.all([...document.fonts].map(f => f.load()))"); }
    const about = (await flat.evaluate("antt.describe()")) as Record<string, any>;

    const results: ContractResult[] = [];
    for (const path of files) {
      const file = relative(root, path), d = about[file], lines = contractLines(path), looks = Object.entries<any>(d.looks).filter(([n]) => !options.only?.look || n === options.only.look);
      const out: ContractResult = { file, layout: [], styles: [], shots: [], problems: [], measured: [], browser: `Chromium ${browser.version()}` };
      results.push(out);
      if (!looks.length) { out.problems.push("it has no looks, so there is nothing to draw or measure"); continue; }
      const named = new Set<string>();
      for (const [look, l] of looks) for (const theme of l.themes) {
        await flat.setViewportSize({ width: l.width, height: 900 });
        await draw(flat, flat, file, look, theme, l);
        for (const p of (await flat.evaluate("antt.partsHere()")) as string[]) named.add(p);
        for (const s of (await flat.evaluate(f => (window as any).antt.styles(f), file)) as any[]) {
          // A part may be missing from one state. It must appear in some state, which is checked below.
          if (s.actual === null) continue;
          out.styles.push({ part: s.part, line: lines.styles[s.part] ?? 1, look, theme, ok: s.actual === s.expected, ...(s.actual === s.expected ? {} : { why: `${s.rule} is ${s.actual}, and the ${s.token} token is ${s.expected}` }) });
        }
        if (options.measures !== false) {
          const m = options.measures ?? defaultMeasures, all = (await flat.evaluate(s => (window as any).antt.drawn(s), m.mainAction || undefined)) as Drawn[];
          out.measured!.push(...measure(all, m).map(r => ({ ...r, look, theme })));
        }
        if (options.shots !== false) out.shots.push({ look, theme, width: l.width, line: lines.looks[look] ?? 1, png: await flat.screenshot({ fullPage: true, animations: "disabled", caret: "hide" }) });
      }
      for (const p of d.styled) if (!named.has(p)) out.problems.push(`the contract styles a part named "${p}", and no look draws one`);
      if (d.layout && options.layout !== false) {
        const [from, to] = d.layout.width, trusted = Object.entries<Range>(d.layout.trusted);
        for (const [p] of trusted) if (!named.has(p)) out.problems.push(`the contract trusts the size of a part named "${p}", and no look draws one`);
        const sizes = trusted.reduce<Record<string, number>[]>((all, [p, [a, b]]) => all.flatMap(s => [{ ...s, [p]: a }, { ...s, [p]: b }]), [{}]);
        for (const [look, l] of looks) for (const theme of l.themes) for (const size of sizes) {
          // The sweep runs in one go, so the pointer's and the focus's effects last through every width.
          await outer.evaluate(w => { document.querySelector("iframe")!.style.width = `${w}px`; }, l.width);
          await draw(outer, frame, file, look, theme, l);
          const r = (await outer.evaluate(([f, a, b, s]) => (window as any).anttSweep(f, a, b, s), [file, from, to, size] as const)) as { swept: any[]; widths: number };
          for (const s of r.swept) out.layout.push({ promise: s.promise, line: lines.layout[s.promise] ?? 1, look, theme, ok: !s.ranges.length, ranges: s.ranges, widths: r.widths, sizes: size, ...(s.error ? { why: s.error } : {}) });
        }
      }
      if (d.browser) {
        const line = lines.browser.at ?? 1, look = async (page: Page, part: string) => { for (const [name, l] of looks) { await page.setViewportSize({ width: l.width, height: 900 }); await draw(page, page, file, name, l.themes[0], l); if (await page.locator(`[data-part="${part}"]`).count()) return { name, theme: l.themes[0] as string }; } return null; };
        const say = (promise: string, at: { name: string; theme: string } | null, why: string | null) => out.layout.push({ promise, line, look: at?.name ?? "", theme: at?.theme ?? "", ok: at !== null && why === null, ranges: [], widths: 1, sizes: {}, ...(at === null ? { why: "no look draws it" } : why ? { why } : {}) });
        for (const part of d.browser.draggable ?? []) {
          const at = await look(flat, part);
          say(`${part} can be dragged by touch`, at, at && (await dragByTouch(flat, part)) ? "the browser took the drag as scrolling" : null);
        }
        for (const zoom of Object.keys(d.browser.centered ?? {}).length ? d.browser.zooms ?? [1, 1.25, 1.5, 2] : []) {
          const zoomed = await browser.newContext({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: zoom, reducedMotion: "reduce", locale: "en-US", timezoneId: "UTC", colorScheme: "light" });
          try {
            await zoomed.route("**/*", serve);
            const page = await zoomed.newPage();
            await page.goto("http://antt.test/frame"); await page.waitForFunction("window.antt");
            for (const [part, within] of Object.entries<string>(d.browser.centered)) { const at = await look(page, part); say(`${part} is in the middle of ${within} at ${zoom * 100}%`, at, at && (await offCenter(page, part, within))); }
          } finally { await zoomed.close(); }
        }
      }
      out.problems.push(...errors.splice(0));
    }
    return results;
  } finally { await browser.close(); }
}

export const shotName = (file: string, s: { look: string; theme: string }): string => `${basename(file).replace(/\.contract\.tsx?$/, "")}-${file.replace(/[^\w]+/g, "_")}-${s.look}-${s.theme}.png`;
export function saveShots(dir: string, results: ContractResult[]): void {
  mkdirSync(dir, { recursive: true });
  for (const r of results) for (const s of r.shots) writeFileSync(join(dir, shotName(r.file, s)), s.png);
}
export const hasBrowser = async (): Promise<boolean> => { try { const { chromium } = await import("playwright"); return existsSync(chromium.executablePath()); } catch { return false; } };
