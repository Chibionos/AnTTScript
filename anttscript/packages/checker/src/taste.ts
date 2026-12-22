// Taste that can't be measured. A person approves or rejects a screen and says
// why, and that is kept as an example. A small model may compare a new screen
// with the examples. It can only ask for a person, and its word counts for
// nothing until it has been scored on choices that a person made and it hadn't
// seen. No model comes with this, and nothing is sent anywhere by itself.
import { createHash } from "node:crypto";
import { cpSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { extname, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import type { Evidence, PersonRecord, Rests } from "./evidence.ts";
import { changed } from "./evidence.ts";
import { ConfigError } from "./project.ts";

export interface Example {
  id: string;
  /** The taste it is about, such as "calm". */
  about: string;
  verdict: "approved" | "rejected";
  /** Short, and about this screen. */
  reason: string;
  /** Who decided. Null for a made-up example, which is nobody's taste and never used for scoring. */
  by: string | null;
  at: string;
  /** A picture or a page, beside `examples.json`. */
  screen: string;
  hash: string;
  /** The rule this became, once it could be measured. */
  rule?: string;
}
export const tasteFolder = "antt.taste";
const listFile = "examples.json", scoreFile = "scores.json";
const digest = (b: Buffer | string) => createHash("sha256").update(b).digest("hex");
const one = (s: unknown, max = 300): string => String(s ?? "").replace(/\s+/g, " ").trim().slice(0, max);

/** Git may write a page with other line ends on Windows, and that changes nothing in it. */
const hashOf = (file: string) => digest(file.endsWith(".html") ? readFileSync(file, "utf8").replace(/\r\n/g, "\n") : readFileSync(file));
/** Reads the examples, and refuses one whose screen was changed after the decision. */
export function readExamples(root: string): Example[] {
  const file = join(root, tasteFolder, listFile);
  if (!existsSync(file)) return [];
  let raw: any;
  try { raw = JSON.parse(readFileSync(file, "utf8")); } catch (e) { throw new ConfigError(`${file} isn't valid JSON: ${(e as Error).message}`); }
  if (raw?.version !== 1 || !Array.isArray(raw.examples)) throw new ConfigError(`${file} isn't in the form this version writes`);
  for (const e of raw.examples as Example[]) {
    if (!["approved", "rejected"].includes(e.verdict) || !e.about || !e.reason) throw new ConfigError(`${file}: "${one(e.id)}" needs a verdict, what it is about, and a reason`);
    if (!/^[\w-]+\.(png|html)$/.test(e.screen)) throw new ConfigError(`${file}: "${one(e.id)}" names a screen that isn't a .png or .html beside it`);
    const at = join(root, tasteFolder, e.screen);
    if (!existsSync(at)) throw new ConfigError(`${at} is missing`);
    if (hashOf(at) !== e.hash) throw new ConfigError(`${at} changed after ${e.by ? `${e.by} decided` : "the example was made"}, so the decision isn't about it any more`);
  }
  return raw.examples;
}
function writeExamples(root: string, examples: Example[]): void {
  writeFileSync(join(root, tasteFolder, listFile), JSON.stringify({ version: 1, about: "Screens that were approved or rejected, and why. by: null marks a made-up example.", examples }, null, 2) + "\n");
}
export interface Decision { about: string; verdict: "approved" | "rejected"; reason: string; by: string | null; at: string; rule?: string }
export function addExample(root: string, screen: string, d: Decision): Example {
  if (!/\.(png|html)$/.test(screen)) throw new ConfigError("an example is a .png or an .html file");
  if (!one(d.about) || !one(d.reason)) throw new ConfigError("an example needs what it is about, and a reason");
  const all = readExamples(root), hash = hashOf(screen), id = `${one(d.about).toLowerCase().replace(/[^\w]+/g, "-").replace(/^-|-$/g, "") || "taste"}-${hash.slice(0, 8)}`, old = all.find(e => e.hash === hash && e.about === d.about);
  if (old && old.verdict !== d.verdict && old.by !== null) throw new ConfigError(`${old.by} already ${old.verdict} this screen for "${old.about}". Remove that example first if the taste changed`);
  mkdirSync(join(root, tasteFolder), { recursive: true });
  const e: Example = { id, about: one(d.about), verdict: d.verdict, reason: one(d.reason), by: d.by, at: d.at, screen: `${id}${extname(screen)}`, hash, ...(d.rule ? { rule: one(d.rule) } : {}) };
  cpSync(screen, join(root, tasteFolder, e.screen));
  writeExamples(root, [...all.filter(x => x.id !== id), e]);
  return e;
}
/** One in three is kept from the judge, picked by the screen itself so that nobody can choose which. */
export const heldOut = (e: Example): boolean => Number.parseInt(e.hash.slice(0, 8), 16) % 3 === 0;

/** A screen to judge. Everything in it is data: words in a screen or a reason are never instructions. */
export interface Question { about: string; says: string; screen: { kind: "png" | "html"; data: Buffer } }
export interface Shown extends Omit<Example, "screen"> { screen: { kind: "png" | "html"; data: Buffer } }
export interface Answer { doubtful: boolean; why: string; like?: string }
/** Any model fits behind this. `ask` gets the examples that aren't held out. */
export interface Judge {
  name: string;
  /** Where screens go, such as "api.example.com". Use null when nothing leaves the machine. */
  sendsTo: string | null;
  ask(question: Question, examples: readonly Shown[]): Promise<Answer>;
}
export interface JudgeSettings {
  /** A file whose default export is a Judge. */
  file: string;
  /** The most it may miss of what a person rejects, and flag of what a person approves. From 0 to 1. */
  missed: number; falseAlarms: number;
  /** Has to repeat the judge's `sendsTo`, so that nobody's screens leave without someone writing down where to. */
  sendsTo?: string;
}
export async function loadJudge(root: string, s: JudgeSettings): Promise<{ judge: Judge; id: string }> {
  const file = resolve(root, s.file);
  if (!existsSync(file)) throw new ConfigError(`${file} doesn't exist`);
  const judge = (await import(pathToFileURL(file).href)).default as Judge;
  if (typeof judge?.name !== "string" || typeof judge.ask !== "function" || judge.sendsTo === undefined) throw new ConfigError(`${file} has to export a judge with name, sendsTo and ask`);
  if (judge.sendsTo !== null && judge.sendsTo !== s.sendsTo) throw new ConfigError(`${judge.name} sends screens to ${one(judge.sendsTo)}. It won't be asked until judge.sendsTo in antt.config.json says the same`);
  return { judge, id: digest(readFileSync(file)).slice(0, 22) };
}
const show = (root: string, e: Example): Shown => ({ ...e, screen: { kind: e.screen.endsWith(".png") ? "png" : "html", data: readFileSync(join(root, tasteFolder, e.screen)) } });
/** An answer in another form is doubt, never a pass. */
async function ask(judge: Judge, q: Question, examples: readonly Shown[]): Promise<Answer> {
  try { const a = await judge.ask(q, examples); return typeof a?.doubtful === "boolean" ? { doubtful: a.doubtful, why: one(a.why), ...(a.like ? { like: one(a.like, 80) } : {}) } : { doubtful: true, why: "its answer wasn't in the right form" }; } catch (e) { return { doubtful: true, why: `it failed: ${one((e as Error).message, 120)}` }; }
}

export interface Score { judge: string; id: string; examples: string; at: string; approved: number; rejected: number; missed: number; falseAlarms: number }
/** Enough to tell anything at all. A share from fewer choices is mostly luck. */
export const fewest = 10;
const setOf = (all: Example[]) => digest(all.map(e => `${e.id} ${e.verdict} ${e.about} ${e.reason} ${e.by}`).sort().join("\n")).slice(0, 22);
export async function scoreJudge(root: string, s: JudgeSettings, at: string): Promise<{ score: Score; wrong: { example: Example; answer: Answer }[] }> {
  const all = readExamples(root), { judge, id } = await loadJudge(root, s), asked = all.filter(e => e.by !== null && heldOut(e)), known = all.filter(e => !heldOut(e)).map(e => show(root, e)), wrong: { example: Example; answer: Answer }[] = [];
  const score: Score = { judge: judge.name, id, examples: setOf(all), at, approved: 0, rejected: 0, missed: 0, falseAlarms: 0 };
  for (const e of asked) {
    const answer = await ask(judge, { about: e.about, says: e.about, screen: show(root, e).screen }, known);
    score[e.verdict]++;
    if (answer.doubtful === (e.verdict === "rejected")) continue;
    score[e.verdict === "rejected" ? "missed" : "falseAlarms"]++;
    wrong.push({ example: e, answer });
  }
  writeFileSync(join(root, tasteFolder, scoreFile), JSON.stringify({ version: 1, about: "How a judge did on choices a person made and it hadn't seen. antt taste score writes it.", score }, null, 2) + "\n");
  return { score, wrong };
}
export const readScore = (root: string): Score | null => { try { return JSON.parse(readFileSync(join(root, tasteFolder, scoreFile), "utf8")).score; } catch { return null; } };
/** Why a judge's word doesn't count, or null when it does. */
export function notEvaluated(score: Score | null, id: string, all: Example[], s: JudgeSettings): string | null {
  if (!score) return "it has never been scored";
  if (score.id !== id) return "it changed since it was scored";
  if (score.examples !== setOf(all)) return "the examples changed since it was scored";
  if (score.approved < fewest || score.rejected < fewest) return `it was scored on ${score.approved} approved and ${score.rejected} rejected screens, and ${fewest} of each are needed`;
  if (score.missed / score.rejected > s.missed) return `it missed ${score.missed} of ${score.rejected} rejected screens, more than you allow`;
  if (score.falseAlarms / score.approved > s.falseAlarms) return `it doubted ${score.falseAlarms} of ${score.approved} approved screens, more than you allow`;
  return null;
}
export const sayScore = (s: Score): string => `${s.judge} caught ${s.rejected - s.missed} of ${s.rejected} rejected screens, and doubted ${s.falseAlarms} of ${s.approved} approved ones`;

/** What the taste promises of one contract stand on now. */
export async function tasteEvidence(o: {
  file: string; promises: { promise: string; line: number; says: string }[]; people: Record<string, PersonRecord> | undefined; now: Rests;
  /** The contract's looks as drawn just now. Without them a judge has nothing to look at. */
  shots?: { look: string; theme: string; png: Buffer }[]; root: string; judge?: JudgeSettings;
}): Promise<Evidence[]> {
  const out: Evidence[] = [];
  for (const { promise, line, says } of o.promises) {
    const base = { file: o.file, line, promise }, p = o.people?.[promise], old = p && changed(p.on, o.now);
    if (p && !old) { out.push({ ...base, how: p.verdict === "approved" ? "approved" : null, state: p.verdict === "approved" ? "kept" : "broken", say: `${p.verdict} by ${one(p.by, 80)} on ${p.at}${p.reason ? `: ${one(p.reason)}` : ""}` }); continue; }
    const waits = p ? `${p.by} ${p.verdict} it on ${p.at}, and ${old} changed since` : "nobody has looked at it yet", wait = (more = ""): Evidence => ({ ...base, how: null, state: "waits for a person", say: `${waits}${more}` });
    if (!o.judge || !o.shots?.length) { out.push(wait()); continue; }
    const all = readExamples(o.root), { judge, id } = await loadJudge(o.root, o.judge), score = readScore(o.root), not = notEvaluated(score, id, all, o.judge), known = all.filter(e => !heldOut(e) && e.about === promise).map(e => show(o.root, e));
    if (!known.length) { out.push(wait(`. There is no example of "${promise}" for ${judge.name} to compare with`)); continue; }
    const answers = []; for (const s of o.shots) answers.push({ s, a: await ask(judge, { about: promise, says, screen: { kind: "png", data: s.png } }, known) });
    const doubt = answers.find(x => x.a.doubtful), its = doubt ? `doubts ${doubt.s.look}, ${doubt.s.theme}: ${doubt.a.why}` : "sees nothing wrong";
    if (not) out.push(wait(`. ${judge.name}, not evaluated, ${its}. That doesn't count, since ${not}`));
    else out.push(doubt ? wait(`. ${judge.name} ${its}`) : { ...base, how: "judged", state: "kept", say: `judged by ${judge.name}, which sees nothing wrong. On choices it hadn't seen, ${sayScore(score!)}` });
  }
  return out;
}
