// The part of CI that may write to GitHub. It runs from the base branch and
// treats the report as data, since the pull request's own job wrote it.
import { execFileSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { approvedBy } from "./approval.ts";
import type { Review } from "./approval.ts";
import { comment } from "./report.ts";
import type { AnttReport } from "./report.ts";

export type Api = (method: string, path: string, body?: unknown) => Promise<any>;
export interface Target { repo: string; pr: number; sha: string }
const MARK = "<!-- anttscript-report -->", CONTEXT = "AnTTScript";
const MAX_FILES = 400, MAX_BYTES = 40_000_000;

export function github(token: string): Api {
  return async (method, path, body) => {
    const r = await fetch(`https://api.github.com${path}`, { method, headers: { authorization: `Bearer ${token}`, accept: "application/vnd.github+json", "x-github-api-version": "2022-11-28", "content-type": "application/json" }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
    if (!r.ok) throw new Error(`GitHub answered ${r.status} to ${method} ${path}`);
    return r.status === 204 ? null : r.json();
  };
}
async function all(api: Api, path: string): Promise<any[]> {
  const out: any[] = [];
  for (let page = 1; page <= 20; page++) { const part = await api("GET", `${path}?per_page=100&page=${page}`); out.push(...part); if (part.length < 100) break; }
  return out;
}

/** Reads a report folder. Refuses anything that isn't a small report and its pictures. */
export function readReport(dir: string, sha: string): { report: AnttReport; pictures: string[] } {
  const pictures = readdirSync(dir).filter(f => f.endsWith(".png")), odd = pictures.find(f => !/^[\w-]{1,200}\.png$/.test(f));
  if (odd || pictures.length > MAX_FILES) throw new Error("the report's pictures aren't what was expected");
  if (pictures.reduce((n, f) => n + statSync(join(dir, f)).size, 0) > MAX_BYTES) throw new Error("the report's pictures are too large");
  const report = JSON.parse(readFileSync(join(dir, "report.json"), "utf8")) as AnttReport;
  if (report.version !== 1 || !Array.isArray(report.contracts) || !Array.isArray(report.behavior) || !Array.isArray(report.problems)) throw new Error("the report can't be read");
  if (report.head !== sha) throw new Error("the report is about another commit");
  for (const c of report.contracts) for (const l of c.looks) for (const f of [l.before, l.after, l.diff]) if (f !== null && !pictures.includes(f)) throw new Error("the report names a picture it doesn't have");
  return { report, pictures };
}

export const branchFor = (pr: number): string => `antt/pr-${pr}`;
export const rawUrl = (repo: string, pr: number, file: string): string => `https://github.com/${repo}/raw/refs/heads/${branchFor(pr)}/${file}`;

/** One commit with no history, replaced each time, so pictures never pile up. */
export function pushReport(dir: string, pictures: string[], t: Target, remote: string): void {
  const work = mkdtempSync(join(tmpdir(), "antt-"));
  try {
    const git = (...a: string[]) => execFileSync("git", ["-c", "user.name=anttscript", "-c", "user.email=anttscript@users.noreply.github.com", ...a], { cwd: work, stdio: "pipe" });
    git("init", "-q", "-b", "report");
    for (const f of [...pictures, "report.json"]) copyFileSync(join(dir, f), join(work, f));
    git("add", "."); git("commit", "-qm", `Report for ${t.sha}`); git("push", "-q", "--force", remote, `HEAD:refs/heads/${branchFor(t.pr)}`);
  } finally { rmSync(work, { recursive: true, force: true }); }
}
export async function postComment(api: Api, t: Target, report: AnttReport): Promise<void> {
  const body = comment(report, f => rawUrl(t.repo, t.pr, f)), old = (await all(api, `/repos/${t.repo}/issues/${t.pr}/comments`)).find(c => c.user?.type === "Bot" && c.body?.startsWith(MARK));
  if (old) await api("PATCH", `/repos/${t.repo}/issues/comments/${old.id}`, { body }); else await api("POST", `/repos/${t.repo}/issues/${t.pr}/comments`, { body });
}

export interface Verdict { state: "success" | "failure" | "pending"; description: string }
export function verdict(report: AnttReport, approver: string | null): Verdict {
  if (report.broken) return { state: "failure", description: `${report.broken} broken` };
  if (!report.browser) return { state: "failure", description: "The browser checks didn't run" };
  const left = report.behavior.filter(o => o.status === "not checked").length;
  if (left) return { state: "failure", description: `${left} couldn't be checked` };
  if (report.needsApproval && !approver) return { state: "pending", description: `${report.needsApproval} changed pictures wait for a person's approval` };
  return { state: "success", description: report.needsApproval ? `Every promise kept. Pictures approved by ${approver}` : "Every promise kept, no picture changed" };
}
export async function setStatus(api: Api, t: Target, report: AnttReport, agents: string[]): Promise<Verdict> {
  const [reviews, commits, pr] = await Promise.all([all(api, `/repos/${t.repo}/pulls/${t.pr}/reviews`) as Promise<Review[]>, all(api, `/repos/${t.repo}/pulls/${t.pr}/commits`), api("GET", `/repos/${t.repo}/pulls/${t.pr}`)]);
  if (pr.head.sha !== t.sha) return { state: "pending", description: "A newer commit replaced this one" };
  const authors = [pr.user?.login, ...commits.flatMap(c => [c.author?.login, c.committer?.login])].filter((x): x is string => typeof x === "string" && x !== "web-flow");
  const v = verdict(report, approvedBy(reviews, { headSha: t.sha, authors, agents }));
  await api("POST", `/repos/${t.repo}/statuses/${t.sha}`, { context: CONTEXT, state: v.state, description: v.description.slice(0, 140) });
  return v;
}

/** `publish <report folder>` after the checks. `review` when someone reviews. */
export async function ci(argv: string[], env = process.env): Promise<number> {
  const need = (k: string) => { const v = env[k]; if (!v) throw new Error(`${k} isn't set`); return v; };
  const t: Target = { repo: need("GITHUB_REPOSITORY"), pr: Number(need("ANTT_PR")), sha: need("ANTT_SHA") };
  if (!/^[\w.-]+\/[\w.-]+$/.test(t.repo) || !Number.isSafeInteger(t.pr) || !/^[0-9a-f]{40}$/.test(t.sha)) throw new Error("the pull request's details look wrong");
  const api = github(need("GITHUB_TOKEN")), agents = (env.ANTT_AGENTS ?? "").split(/[\s,]+/).filter(Boolean);
  let report: AnttReport;
  if (argv[0] === "publish") {
    const dir = argv[1]!, r = readReport(dir, t.sha);
    report = r.report;
    pushReport(dir, r.pictures, t, `https://x-access-token:${need("GITHUB_TOKEN")}@github.com/${t.repo}.git`);
    await postComment(api, t, report);
  } else if (argv[0] === "review") {
    const file = await api("GET", `/repos/${t.repo}/contents/report.json?ref=${encodeURIComponent(branchFor(t.pr))}`), dir = mkdtempSync(join(tmpdir(), "antt-"));
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, "report.json"), Buffer.from(file.content, "base64"));
    report = JSON.parse(readFileSync(join(dir, "report.json"), "utf8"));
    rmSync(dir, { recursive: true });
    if (report.head !== t.sha) { console.log("The report for this commit isn't ready yet."); return 0; }
  } else throw new Error("say publish or review");
  const v = await setStatus(api, t, report, agents);
  console.log(`${v.state}: ${v.description}`);
  return 0;
}
