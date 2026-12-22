// Needs a real Chromium: npx playwright install chromium, then npm run test:browser.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { join, resolve } from "node:path";
import { chromium } from "playwright";
import type { Browser, Page } from "playwright";
import * as esbuild from "esbuild";
import { checkContracts, comparePictures, defaultCss, findContracts } from "../src/index.ts";
import * as S from "../../screen/src/index.ts";
import { css } from "./states.contract.ts";
import { css as touchCss } from "./touch.contract.ts";
import { fine } from "../../screen/test/attacks.ts";

const shop = resolve(import.meta.dirname, "../../../examples/shop/src");
const good = join(shop, "Checkout.contract.ts"), broken = join(shop, "../broken/Checkout.contract.ts");

test("the good checkout keeps every rule at every width", async () => {
  const [r] = await checkContracts([good], { root: shop });
  assert.deepEqual(r!.problems, []);
  assert.deepEqual(r!.layout.filter(l => !l.ok), []);
  assert.deepEqual(r!.styles.filter(s => !s.ok), []);
  assert.ok(r!.layout.every(l => l.widths === 1601));
  assert.equal(r!.shots.length, 6);
});
test("the broken checkout loses Cancel on a phone and uses the wrong token", async () => {
  const [r] = await checkContracts([broken], { root: resolve(shop, "..") });
  const cancel = r!.layout.find(l => l.promise === "cancelVisible")!;
  assert.equal(cancel.ok, false);
  assert.equal(cancel.ranges[0]![0], 320);
  assert.ok(r!.styles.some(s => s.part === "pay" && !s.ok));
});
test("drawing twice gives the same picture, pixel for pixel", async () => {
  const [a] = await checkContracts([good], { root: shop, layout: false }), [b] = await checkContracts([good], { root: shop, layout: false });
  a!.shots.forEach((s, i) => assert.equal(comparePictures(s.png, b!.shots[i]!.png).changed, 0, s.look));
  const light = a!.shots.find(s => s.look === "ready" && s.theme === "light")!, hover = a!.shots.find(s => s.look === "readyHover")!;
  assert.ok(hover && light);
});
test("the layout is measured in every theme, and while pointed at or focused", async () => {
  const [r] = await checkContracts([join(import.meta.dirname, "states.contract.ts")], { root: import.meta.dirname, css, shots: false });
  assert.deepEqual(r!.problems, []);
  assert.deepEqual(r!.layout.map(l => [l.look, l.theme, l.ok]), [["plain", "light", true], ["themes", "light", true], ["themes", "dark", false], ["pointed", "light", false], ["focused", "light", false], ["after", "light", true]]);
  assert.ok(r!.layout.every(l => l.ok || (l.ranges.length === 1 && l.ranges[0]![0] === 320 && l.ranges[0]![1] === 400)));
});
test("text that wraps, a drag the browser takes over and a dot off its middle are found, and nothing else", async () => {
  const [r] = await checkContracts([join(import.meta.dirname, "touch.contract.ts")], { root: import.meta.dirname, css: touchCss, shots: false });
  assert.deepEqual(r!.problems, []);
  assert.deepEqual([...new Set(r!.layout.filter(l => !l.ok).map(l => l.promise.replace(/ at \d+%/, "")))].sort(), ["longFits", "offDot is in the middle of ring", "slippery can be dragged by touch"]);
});
test("finds every contract", () => assert.equal(findContracts(resolve(shop, "..")).length, 2));

// The page draws a checked screen where the layout rules say. Chrome has to agree.
let browser: Browser, page: Page;
before(async () => {
  browser = await chromium.launch();
  page = await browser.newPage();
  const js = (await esbuild.build({ stdin: { contents: `import * as S from ${JSON.stringify(resolve(import.meta.dirname, "../../screen/src/index.ts"))}; window.S = S;`, resolveDir: import.meta.dirname, loader: "ts" }, bundle: true, write: false, format: "iife", conditions: ["browser"] })).outputFiles[0]!.text;
  await page.setContent(`<!doctype html><style>${defaultCss()}</style><body>`);
  await page.addScriptTag({ content: js });
  await page.evaluate("Promise.all([...document.fonts].map(f => f.load()))");
});
after(() => browser?.close());
const disagreements = (screen: S.Screen, widths: number[], order = S.sampleOrder) => page.evaluate(([screen, widths, order]) => {
  const S = (window as any).S, out: unknown[] = [];
  for (const theme of S.themeNames) for (const phase of S.phases) for (const w of widths as number[]) {
    const scene = S.layout(screen, w, order, phase), el = S.render(scene, theme, document);
    document.body.replaceChildren(el);
    out.push(...S.compare(el, scene).map((d: object) => ({ w, phase, ...d })));
  }
  return out.slice(0, 5);
}, [screen, widths, order] as const);
for (const [name, screen] of fine) test(`Chrome agrees with the layout: ${name}`, async () => {
  assert.deepEqual(await disagreements(screen, [320, 375, 479, 480, 768, 1280, 1920]), []);
});
test("Chrome agrees on the width of every letter, at every size", async () => {
  const wrong = await page.evaluate(() => {
    const S = (window as any).S, chars: string[] = [], out: string[] = [];
    for (let c = 32; c < 0x2100; c++) if (S.canMeasure(String.fromCharCode(c))) chars.push(String.fromCharCode(c));
    const span = document.createElement("span");
    document.body.replaceChildren(span);
    for (const strong of [false, true]) for (const size of [14, 15, 16, 17, 20, 28, 40]) {
      span.setAttribute("style", `${S.textCss}white-space:pre;font-size:${size}px;font-weight:${strong ? 600 : 400}`);
      for (const c of chars) { span.textContent = c.repeat(40); const w = span.getBoundingClientRect().width, want = S.textWidth(c.repeat(40), size, strong); if (Math.abs(w - want) > 1) out.push(`${c} at ${size}: ${w}, not ${want}`); }
    }
    return out.slice(0, 5);
  });
  assert.deepEqual(wrong, []);
});
