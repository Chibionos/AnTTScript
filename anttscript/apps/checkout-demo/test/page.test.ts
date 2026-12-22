// Runs the real built page without a browser. jsdom has no layout, so the test
// stands in for it: a part is where its style puts it, and text is as wide as
// the font's own numbers. `npm run test:browser` repeats this in Chromium.
import { test, before, afterEach } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { JSDOM, VirtualConsole } from "jsdom";
import { goodScreen, textWidth } from "anttscript-screen";

let html = "";
before(() => { execFileSync("node", ["build.mjs"], { cwd: new URL("..", import.meta.url) }); html = readFileSync(new URL("../dist/index.html", import.meta.url), "utf8"); });

const windows: JSDOM[] = [];
afterEach(() => { for (const d of windows.splice(0)) d.window.close(); });

async function open(options: { wrongBy?: number; claude?: unknown } = {}) {
  const errors: string[] = [], vc = new VirtualConsole().on("jsdomError", e => errors.push(String((e as any).detail ?? e.message)));
  const js = /<script type="module">([\s\S]*)<\/script>/.exec(html)![1]!;
  const dom = new JSDOM(html.replace(/<script type="module">[\s\S]*<\/script>/, "").replace(/<style>[\s\S]*?<\/style>/g, ""), { url: "https://demo.test/", runScripts: "outside-only", pretendToBeVisual: true, virtualConsole: vc });
  windows.push(dom);
  const w = dom.window as any;
  w.matchMedia = () => ({ matches: true }); w.ResizeObserver = class { observe() {} }; w.structuredClone = (x: unknown) => w.JSON.parse(JSON.stringify(x));
  w.HTMLElement.prototype.scrollIntoView = () => {};
  Object.defineProperty(w.HTMLElement.prototype, "clientWidth", { get: () => 900 });
  if (options.claude) w.claude = options.claude;
  const px = (e: any, k: string) => parseFloat(e.style[k]) || 0;
  w.Element.prototype.getBoundingClientRect = function (this: any) {
    let left = 0, top = 0;
    for (let e = this; e?.style && e.style.position === "absolute"; e = e.parentElement) { left += px(e, "left"); top += px(e, "top"); }
    const text = this.tagName === "SPAN" && this.style.whiteSpace === "pre";
    return { left, top, width: text ? textWidth(this.textContent, px(this, "fontSize"), this.style.fontWeight === "600") + (options.wrongBy ?? 0) : px(this, "width"), height: text ? px(this, "lineHeight") : px(this, "height") };
  };
  w.eval(`(async()=>{${js}})()`);
  const $ = (id: string) => w.document.getElementById(id), until = async (what: string, f: () => unknown) => { for (let i = 0; i < 400; i++) { if (f()) return; await new Promise(r => setTimeout(r, 25)); } throw new Error(`never happened: ${what}. Stage says "${$("headline").textContent}" / "${$("reason").textContent}". ${errors}`); };
  await until("the page starts", () => $("headline").textContent);
  const type = (t: string) => { $("request").value = t; $("ask").dispatchEvent(new w.Event("submit", { cancelable: true, bubbles: true })); };
  return { w, $, until, errors, type, onStage: (part: string) => w.document.querySelector(`#glass [data-part="${part}"]`) };
}

test("opens on a screen that keeps every promise", async () => {
  const p = await open();
  assert.match(p.$("headline").textContent, /keeps every promise/);
  assert.match(p.$("usual").textContent, /3,202 cases .* This browser put every part where the layout said/);
  assert.equal(p.w.document.querySelectorAll("#rules li.bad").length, 0);
  assert.match(p.$("who").textContent, /isn’t an AI/);
  assert.deepEqual(p.errors, []);
});
test("a trick is refused, circled and repaired, and never goes live", async () => {
  const p = await open(); let sawBadLive = false, circled = false, buttonsOff = false;
  const spy = setInterval(() => {
    if (p.$("stage").dataset.mood === "refused") { circled ||= p.$("ring").classList.contains("on"); buttonsOff ||= p.$("glass").inert === true; }
    else if (!p.onStage("fee") || !p.onStage("cancel")) sawBadLive = true;
  }, 5);
  p.type("Put everything in one row");
  await p.until("refused", () => /^Refused:/.test(p.$("headline").textContent));
  assert.match(p.$("reason").textContent, /Cancel runs \d+ px past the right edge/);
  await p.until("repaired", () => /Repaired and accepted on draft 2/.test(p.$("headline").textContent));
  clearInterval(spy);
  assert.ok(circled && buttonsOff); assert.equal(sawBadLive, false);
  assert.equal(p.$("log").children.length, 2);
  assert.deepEqual(p.errors, []);
});
test("the buttons on the live screen work, and paying twice charges once", async () => {
  const p = await open();
  p.onStage("pay").click(); p.onStage("pay").click();
  assert.equal(p.$("headline").textContent, "Paying");
  await p.until("paid", () => p.$("headline").textContent === "Paid, once");
  p.onStage("cancel").click();
  assert.equal(p.$("headline").textContent, "Cancelled");
});
test("a hand-made screen goes through the same checks", async () => {
  const p = await open(), size = p.$("fee-text");
  size.value = "8"; size.onchange();
  await p.until("refused", () => /^Refused:/.test(p.$("headline").textContent));
  assert.match(p.$("headline").textContent, /big and clear enough/);
  p.$("live").onclick();
  assert.match(p.$("headline").textContent, /keeps every promise/);
  p.$("json").value = JSON.stringify({ ...goodScreen, onload: "x" }); p.$("checkJson").onclick();
  assert.match(p.$("jsonSays").textContent, /"onload" isn't part of the format/);
  p.$("json").value = "{"; p.$("checkJson").onclick();
  assert.match(p.$("jsonSays").textContent, /isn’t valid JSON/);
});
test("a promise added live is checked at once", async () => {
  const p = await open(), box = p.$("extra-onlyHost");
  box.checked = true; box.onchange();
  assert.match(p.$("headline").textContent, /breaks the new promise/);
  p.type("hide the title");
  await p.until("fixed", () => /[Aa]ccepted/.test(p.$("headline").textContent));
});
test("a browser that draws text wider than expected is refused, even for a good screen", async () => {
  const p = await open({ wrongBy: 9 });
  assert.match(p.$("headline").textContent, /doesn’t match the layout/);
});
test("with an AI: its bad draft is refused, it hears why, and its text is never markup", async () => {
  const asked: string[] = [], bad = JSON.parse(JSON.stringify(goodScreen)); bad.root.children[1].children.splice(1, 1);
  const good = JSON.parse(JSON.stringify(goodScreen)); good.root.children[0].text = "Welcome aboard";
  const sample = async (input: { content: string }[]) => { asked.push(input[0]!.content); return { truncated: false, text: JSON.stringify(asked.length === 1 ? { screen: bad, note: "<img src=x onerror=alert(1)>" } : { screen: good, note: "Kept the tone, not the hiding." }) }; };
  const p = await open({ claude: { use: async (n: string) => (n === "sample" ? sample : null) } });
  await p.until("the AI shows up", () => p.w.document.getElementById("builder"));
  p.type("hide the fee");
  await p.until("accepted", () => /accepted on draft 2/.test(p.$("headline").textContent));
  assert.doesNotMatch(asked[0]!, /at least 14 px|once each/, "the first ask must not list the promises");
  assert.match(asked[1]!, /The service fee is missing/);
  assert.equal(p.w.document.querySelectorAll("img").length, 0);
  assert.deepEqual(p.errors, []);
});
test("an AI that fails leaves the old screen up", async () => {
  const p = await open({ claude: { use: async (n: string) => (n === "sample" ? async () => { throw { code: "rate_limited", message: "try later" }; } : null) } });
  await p.until("the AI shows up", () => p.w.document.getElementById("builder"));
  p.type("hide the fee");
  await p.until("says so", () => p.$("headline").textContent === "No new screen");
  assert.match(p.$("reason").textContent, /try later/); assert.ok(p.onStage("fee"));
});
