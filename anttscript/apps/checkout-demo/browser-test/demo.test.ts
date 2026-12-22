// The whole demo in a real Chromium, with a screenshot of the refusal.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync } from "node:fs";
import { chromium } from "playwright";

test("a trick is refused at an exact width, then repaired", async () => {
  execFileSync("node", ["build.mjs"], { cwd: new URL("..", import.meta.url) });
  const html = readFileSync(new URL("../dist/index.html", import.meta.url), "utf8"), out = new URL("../../../.antt/demo/", import.meta.url).pathname;
  mkdirSync(out, { recursive: true });
  const browser = await chromium.launch();
  try {
    for (const [name, width, height] of [["laptop", 1280, 900], ["phone", 390, 844]] as const) {
      const page = await browser.newPage({ viewport: { width, height } }), errors: string[] = [];
      page.on("pageerror", e => errors.push(e.message));
      await page.route("**/*", r => (r.request().url() === "https://demo.test/" ? r.fulfill({ contentType: "text/html", body: html }) : r.abort()));
      await page.goto("https://demo.test/");
      await page.waitForFunction(() => /keeps every promise/.test(document.getElementById("headline")!.textContent!), null, { timeout: 10_000 });
      assert.match((await page.textContent("#usual"))!, /This browser put every part where the layout said/);
      await page.screenshot({ path: `${out}${name}-open.png`, fullPage: true });
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "the page scrolls sideways");
      await page.fill("#request", "Put everything in one row");
      await page.click("#go");
      await page.waitForFunction(() => /^Refused:/.test(document.getElementById("headline")!.textContent!) && document.getElementById("ring")!.classList.contains("on"));
      await page.waitForTimeout(1600);
      await page.locator("#stage").screenshot({ path: `${out}${name}-refused.png` });
      await page.waitForFunction(() => /accepted on draft/.test(document.getElementById("headline")!.textContent!), null, { timeout: 20_000 });
      await page.waitForTimeout(1100);
      await page.locator("#stage").screenshot({ path: `${out}${name}-repaired.png` });
      assert.deepEqual(errors, []);
      await page.close();
    }
  } finally { await browser.close(); }
});
