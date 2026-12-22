// A changed picture needs a yes from a person who didn't write the change.
export interface Review { state: string; commit_id: string | null; user: { login: string; type: string } | null; submitted_at?: string }

/**
 * Only each person's latest review on the exact head commit counts. Bots and
 * listed agent accounts never do, and neither does anyone who wrote a commit.
 */
export function approvedBy(reviews: readonly Review[], pr: { headSha: string; authors: readonly string[]; agents?: readonly string[] }): string | null {
  const lower = (s: string) => s.toLowerCase(), no = new Set([...pr.authors, ...(pr.agents ?? [])].map(lower)), latest = new Map<string, Review>();
  for (const r of reviews) {
    if (!r.user || r.user.type !== "User" || lower(r.user.login).endsWith("[bot]") || no.has(lower(r.user.login))) continue;
    if (r.state === "APPROVED" || r.state === "CHANGES_REQUESTED" || r.state === "DISMISSED") latest.set(lower(r.user.login), r);
  }
  const all = [...latest.values()];
  if (all.some(r => r.state === "CHANGES_REQUESTED")) return null;
  return all.find(r => r.state === "APPROVED" && r.commit_id === pr.headSha)?.user!.login ?? null;
}
