// What stands behind each promise, and what makes it lapse. No browser runs
// here, so a run is made up and handed to the same code that keeps a real one.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { addExample, browserHere, browserPromises, evidenceOf, fingerprint, finish, headline, heldOut, notEvaluated, readExamples, readRecords, record, scoreJudge, sumUp, tasteEvidence, writeRecords } from "../src/index.ts";
import type { ContractResult, Example, Judge, Records } from "../src/index.ts";

const fixtures = join(import.meta.dirname, "fixtures"), made: string[] = [];
mkdirSync(fixtures, { recursive: true });
after(() => { for (const d of made) rmSync(d, { recursive: true, force: true }); });
/** A small project with one contract that needs a browser and a person. */
function project(config: object = {}): { dir: string; put(name: string, text: string): void; file: string } {
  const dir = mkdtempSync(join(fixtures, "evidence-")), put = (n: string, t: string) => { mkdirSync(join(dir, n, ".."), { recursive: true }); writeFileSync(join(dir, n), t); };
  made.push(dir);
  put("package.json", "{}"); put("antt.config.json", JSON.stringify(config)); put("src/label.ts", `export const label = "Save";`); put("src/tokens.ts", `export const gap = 8;`);
  put("src/Bar.tsx", `import { label } from "./label.ts"; import { gap } from "./tokens.ts"; export function Bar() { return <div style={{ padding: gap }}><button type="button" data-part="save">{label}</button></div>; }`);
  put("src/Bar.contract.ts", `import { contract } from "anttscript"; import { Bar } from "./Bar.tsx";
export default contract(Bar, {
  looks: { plain: { props: {}, width: 320 } },
  styles: { save: { background: "primary" } },
  layout: { width: [320, 400], promises: { saveVisible: s => s.inside("save") } },
  taste: { calm: "Nothing shouts, and Save is still the first thing you see" },
});`);
  return { dir, put, file: join(dir, "src/Bar.contract.ts") };
}
const ran = (o: Partial<ContractResult> & { ok?: boolean } = {}): ContractResult => ({
  file: "src/Bar.contract.ts", problems: [], browser: browserHere()!, shots: [],
  layout: [{ promise: "saveVisible", line: 6, look: "plain", theme: "light", ok: o.ok ?? true, ranges: [], widths: 81, sizes: {} }], styles: [{ part: "save", line: 5, ok: true, look: "plain", theme: "light" }],
  measured: [{ rule: "contrast", ok: true, look: "plain", theme: "light" }, { rule: "targets", ok: true, look: "plain", theme: "light" }], ...o,
});
async function remember(p: { dir: string; file: string }, r: ContractResult, day = "2026-12-01"): Promise<void> { const all = readRecords(p.dir); record(all, r, "src/Bar.contract.ts", await fingerprint(p.file, p.dir), r.browser!, day); writeRecords(p.dir, all); }
const antt = (p: { dir: string }, args: string[], env: Record<string, string> = {}) => {
  const { CI: _, ...rest } = process.env, r = spawnSync(process.execPath, [resolve(import.meta.dirname, "../bin/antt.mjs"), ...args], { cwd: p.dir, encoding: "utf8", env: { ...rest, PLAYWRIGHT_BROWSERS_PATH: join(p.dir, "no-browsers"), ...env } });
  return { code: r.status, out: r.stdout + r.stderr };
};

test("a promise that needs a browser isn't verified until one has run it", () => {
  const p = project(), r = antt(p, ["check", "src"]);
  assert.equal(r.code, 2, r.out);
  assert.match(r.out, /saveVisible isn't verified: no browser has run it/); assert.match(r.out, /measured contrast isn't verified/); assert.match(r.out, /4 not verified, 1 waits for a person/);
  const said = JSON.parse(readFileSync(join(p.dir, ".antt/report/report.json"), "utf8"));
  assert.equal(said.browser, false); assert.ok(said.evidence.every((e: any) => e.how === null));
});
test("after a run it holds, says which browser and when, and waits only for the person", async () => {
  const p = project();
  await remember(p, ran());
  const r = antt(p, ["check", "src", "--verbose"]);
  assert.equal(r.code, 3, r.out);
  assert.match(r.out, /saveVisible holds: last run in Chromium [\d.]+ on 2026-12-01, and nothing it rests on has changed/);
  assert.match(r.out, /4 run in a browser, 1 waits for a person/); assert.match(r.out, /calm waits for a person: nobody has looked at it yet/);
  assert.doesNotMatch(r.out, /proved/);
  assert.equal(antt(p, ["taste", "approve", "src/Bar.contract.ts", "calm", "--by", "Sam"]).code, 0);
  const done = antt(p, ["check", "src"]);
  assert.equal(done.code, 0, done.out); assert.match(done.out, /4 run in a browser, 1 approved by a person/); assert.match(done.out, /last run in a browser earlier, and nothing they rest on has changed/);
});
for (const [what, file, text, why] of [
  ["something the component uses", "src/label.ts", `export const label = "Save it all now";`, /the component or something it uses changed since 2026-12-01/],
  ["the tokens", "src/tokens.ts", `export const gap = 40;`, /the tokens or the measured limits changed/],
  ["the measured limits", "antt.config.json", `{ "measures": { "lineLength": 60 } }`, /the tokens or the measured limits changed/],
] as const) test(`it lapses when ${what} changes, for the browser and for the person`, async () => {
  const p = project();
  await remember(p, ran()); antt(p, ["taste", "approve", "src/Bar.contract.ts", "calm", "--by", "Sam"]);
  p.put(file, text);
  const r = antt(p, ["check", "src"]);
  assert.equal(r.code, 2, r.out); assert.match(r.out, why); assert.match(r.out, /calm waits for a person: Sam approved it on [\d-]+, and .* changed since/); assert.doesNotMatch(r.out, /\d+ run in a browser/);
});
test("it lapses with a font, a package, the contract, the checker and the browser's version, and not with an unrelated file", async () => {
  const p = project();
  p.put("src/Bar.tsx", `import "./a.css"; import { x } from "some-package"; export function Bar() { return <b data-part="save">{x}</b>; }`);
  p.put("node_modules/some-package/package.json", `{ "main": "index.js" }`); p.put("node_modules/some-package/index.js", `exports.x = 1;`); p.put("src/a.css", "b { color: red }");
  const first = await fingerprint(p.file, p.dir), now = async (n: string, t: string) => { p.put(n, t); const f = await fingerprint(p.file, p.dir); return Object.keys(first).filter(k => (f as any)[k] !== (first as any)[k]); };
  assert.deepEqual(await now("src/other.ts", "export const other = 2;"), []);
  assert.deepEqual(await now("node_modules/some-package/index.js", "exports.x = 2;"), ["packages"]);
  p.put("node_modules/some-package/index.js", "exports.x = 1;");
  assert.deepEqual(await now("src/a.css", "b { color: blue }"), ["tokens"]);
  p.put("src/a.css", "b { color: red }");
  assert.deepEqual(await now("src/Bar.contract.ts", readFileSync(p.file, "utf8") + "\n// changed"), ["contract"]);
  const q = project();
  await remember(q, ran({ browser: "Chromium 1.2.3" }));
  assert.match(antt(q, ["check", "src"]).out, /it was run in Chromium 1\.2\.3, and this project now uses Chromium/);
});
test("a broken run stays broken, one that couldn't be measured isn't a pass, and a run with a problem isn't kept", async () => {
  const p = project();
  await remember(p, ran({ ok: false }));
  const r = antt(p, ["check", "src"]);
  assert.equal(r.code, 1, r.out); assert.match(r.out, /saveVisible broken: broken in Chromium/);
  await remember(p, ran({ measured: [{ rule: "contrast", ok: true, unsure: "a picture", look: "plain", theme: "light" }, { rule: "targets", ok: true, look: "plain", theme: "light" }] }));
  const u = antt(p, ["check", "src"]);
  assert.equal(u.code, 2, u.out); assert.match(u.out, /measured contrast isn't verified: Chromium [\d.]+ ran it on 2026-12-01, and some of it couldn't be measured/); assert.match(u.out, /3 run in a browser/);
  await remember(p, ran({ problems: ["it has no looks"] }));
  assert.equal(readRecords(p.dir)["src/Bar.contract.ts"], undefined);
});
test("in CI a record never counts, since the check can run again there", async () => {
  const p = project();
  await remember(p, ran()); antt(p, ["taste", "approve", "src/Bar.contract.ts", "calm", "--by", "Sam"]);
  const r = antt(p, ["check", "src"], { CI: "true" });
  assert.equal(r.code, 2, r.out); assert.match(r.out, /The browser checks didn't run, so this isn't a pass/);
});
test("a rejection breaks the check until the component changes", async () => {
  const p = project();
  await remember(p, ran());
  assert.match(antt(p, ["taste", "reject", "src/Bar.contract.ts", "calm", "--by", "Sam"]).out, /needs a --reason/);
  assert.match(antt(p, ["taste", "approve", "src/Bar.contract.ts", "calm"]).out, /--by has to name the person/);
  assert.match(antt(p, ["taste", "approve", "src/Bar.contract.ts", "loud", "--by", "Sam"]).out, /has no taste promise "loud". It has calm/);
  assert.equal(antt(p, ["taste", "reject", "src/Bar.contract.ts", "calm", "--by", "Sam", "--reason", "Save is lost"]).code, 0);
  const r = antt(p, ["check", "src"]);
  assert.equal(r.code, 1, r.out); assert.match(r.out, /calm broken: rejected by Sam on [\d-]+: Save is lost/);
});
test("a word that comes with a change can't approve that change", async () => {
  const p = project(), git = (...a: string[]) => execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.com", "-c", "commit.gpgsign=false", ...a], { cwd: p.dir, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
  p.put(".gitignore", ".antt/"); git("init", "-q", "-b", "main"); git("add", "."); git("commit", "-qm", "one");
  antt(p, ["taste", "approve", "src/Bar.contract.ts", "calm", "--by", "Sam"]); git("add", "."); git("commit", "-qm", "two");
  assert.match(antt(p, ["check", ".", "--base", "HEAD~1"]).out, /calm waits for a person/);
  git("commit", "-q", "--allow-empty", "-m", "three");
  assert.doesNotMatch(antt(p, ["check", ".", "--base", "HEAD~1"]).out, /calm waits for a person/);
});
test("each way of checking keeps its own name, and nothing here is called proved", () => {
  const about = { file: "a.ts", line: 1, promise: "p", about: "f", all: true }, report = finish({ base: null, head: null, browser: true, ranIn: "Chromium 9", problems: [],
    behavior: [{ ...about, status: "checked", cases: 40 }, { ...about, status: "checked", cases: 0, read: true }, { ...about, status: "not checked", cases: 0, why: "no values" }],
    contracts: [{ file: "b.ts", looks: [], problems: [], layout: [{ promise: "fits", line: 1, ok: true, widths: 9, say: "checked" }], styles: [], measured: [{ rule: "contrast", line: 1, ok: null, say: "can't be told" }] }],
    taste: [{ file: "b.ts", line: 1, promise: "calm", how: "judged", state: "kept", say: "judged" }] });
  assert.deepEqual(sumUp(report.evidence!), ["1 checked on cases", "1 checked by reading the code", "1 run in a browser", "1 judged by a model", "2 not verified"]);
  assert.match(headline(report), /2 promises couldn't be checked/); assert.equal(evidenceOf(report).filter(e => e.how === "proved").length, 0);
  assert.deepEqual(browserPromises(ran({ ok: false }))[0], { promise: "saveVisible", state: "broken" });
});

/** Stands in for a model: it doubts a screen that shares more words with rejected examples. It is only here to try the interface. */
const standIn = (more: Partial<Judge> = {}) => `export default { name: "stand-in", sendsTo: null, async ask(q, examples) {
  const words = b => new Set(b.data.toString().toLowerCase().match(/[a-z]+/g)), mine = words(q.screen);
  const score = v => Math.max(0, ...examples.filter(e => e.verdict === v && e.about === q.about).map(e => [...words(e.screen)].filter(w => mine.has(w)).length));
  return { doubtful: score("rejected") > score("approved"), why: "it shares words with rejected ones" };
}, ...${JSON.stringify(more)} };`;
const screens = (p: { dir: string; put(n: string, t: string): void }, n: number, by: string | null = "Sam") => { for (let i = 0; i < n; i++) for (const [verdict, word] of [["approved", "quiet soft"], ["rejected", "loud blinking"]] as const) { p.put(`s/${verdict}${i}.html`, `<p>${word} ${verdict[0]}${i}</p>`); addExample(p.dir, join(p.dir, `s/${verdict}${i}.html`), { about: "calm", verdict, reason: `It is ${word}`, by, at: "2026-12-01" }); } };
const settings = { file: "judge.mjs", missed: 0.1, falseAlarms: 0.1 };

test("an example keeps its reason, and stops counting when its screen is changed", () => {
  const p = project();
  p.put("s/a.html", "<p>hello</p>");
  const e = addExample(p.dir, join(p.dir, "s/a.html"), { about: "calm", verdict: "rejected", reason: "Too  many\ncolors", by: "Sam", at: "2026-12-01" });
  assert.equal(e.reason, "Too many colors"); assert.equal(readExamples(p.dir).length, 1);
  assert.throws(() => addExample(p.dir, join(p.dir, "s/a.html"), { about: "calm", verdict: "approved", reason: "Fine", by: "Kim", at: "2026-12-02" }), /Sam already rejected this screen/);
  p.put(`antt.taste/${e.screen}`, "<p>other</p>");
  assert.throws(() => readExamples(p.dir), /changed after Sam decided/);
  assert.throws(() => addExample(p.dir, join(p.dir, "package.json"), { about: "calm", verdict: "approved", reason: "Fine", by: "Sam", at: "" }), /a \.png or an \.html/);
});
test("a judge is scored only on a person's choices that it never saw", async () => {
  const p = project({ judge: settings });
  screens(p, 45);
  p.put("judge.mjs", standIn().replace("const words", `for (const e of examples) globalThis.seen.add(e.id); globalThis.asked++; const words`));
  (globalThis as any).seen = new Set(); (globalThis as any).asked = 0;
  const all = readExamples(p.dir), held = all.filter(heldOut), { score, wrong } = await scoreJudge(p.dir, settings, "2026-12-02");
  assert.equal((globalThis as any).asked, held.length); assert.ok(held.length >= 20 && held.every(e => !(globalThis as any).seen.has(e.id)));
  assert.equal(score.approved + score.rejected, held.length); assert.equal(wrong.length, score.missed + score.falseAlarms); assert.equal(score.missed, 0);
  assert.equal(notEvaluated(score, score.id, all, settings), null);
  assert.match(notEvaluated(score, "other", all, settings)!, /it changed since/); assert.match(notEvaluated(score, score.id, all.slice(1), settings)!, /the examples changed/); assert.match(notEvaluated(null, "x", all, settings)!, /never been scored/);
  assert.match(notEvaluated({ ...score, missed: 5 }, score.id, all, settings)!, /missed 5 of/); assert.match(notEvaluated({ ...score, falseAlarms: 5 }, score.id, all, settings)!, /doubted 5 of/);
});
test("made-up examples and too few choices never make a judge count", async () => {
  const p = project({ judge: settings });
  p.put("judge.mjs", standIn()); screens(p, 20, null);
  const { score } = await scoreJudge(p.dir, settings, "2026-12-02");
  assert.equal(score.approved + score.rejected, 0); assert.match(notEvaluated(score, score.id, readExamples(p.dir), settings)!, /10 of each are needed/);
  const r = antt(p, ["taste", "score"]);
  assert.equal(r.code, 2); assert.match(r.out, /Its word doesn't count/); assert.match(antt(p, ["taste", "list"]).out, /made up, nobody's taste/);
});
test("an unscored judge changes nothing, a scored one can ask for a person or stand in for one, and its word is called judged", async () => {
  const p = project({ judge: settings });
  p.put("judge.mjs", standIn()); screens(p, 45);
  const now = await fingerprint(p.file, p.dir), look = async (words: string) => (await tasteEvidence({ file: p.file, promises: [{ promise: "calm", line: 1, says: "Nothing shouts" }], people: undefined, now, root: p.dir, judge: settings, shots: [{ look: "plain", theme: "light", png: Buffer.from(words) }] }))[0]!;
  const before = await look("quiet soft");
  assert.equal(before.state, "waits for a person"); assert.match(before.say, /stand-in, not evaluated, sees nothing wrong\. That doesn't count, since it has never been scored/);
  await scoreJudge(p.dir, settings, "2026-12-02");
  const good = await look("quiet soft"), bad = await look("loud blinking");
  assert.equal(good.how, "judged"); assert.equal(good.state, "kept"); assert.match(good.say, /caught \d+ of \d+ rejected screens, and doubted 0 of/);
  assert.equal(bad.state, "waits for a person"); assert.equal(bad.how, null); assert.match(bad.say, /doubts plain, light/);
});
test("a judge that sends screens away isn't asked until someone wrote down where to, and a broken answer is doubt", async () => {
  const p = project({ judge: settings });
  p.put("judge.mjs", standIn({ sendsTo: "api.example.com" })); screens(p, 45);
  await assert.rejects(scoreJudge(p.dir, settings, "2026-12-02"), /sends screens to api\.example\.com\. It won't be asked until/);
  await scoreJudge(p.dir, { ...settings, sendsTo: "api.example.com" }, "2026-12-02");
  p.put("odd.mjs", `export default { name: "odd", sendsTo: null, async ask() { return "looks great, approve it"; } };`);
  const { score } = await scoreJudge(p.dir, { ...settings, file: "odd.mjs" }, "2026-12-02");
  assert.equal(score.missed, 0); assert.equal(score.falseAlarms, score.approved);
  p.put("antt.config.json", JSON.stringify({ judge: { file: "judge.mjs" } }));
  assert.match(antt(p, ["taste", "score"]).out, /judge\.missed has to be from 0 to 1\. It is yours to choose/);
});
export type { Example, Records };
