// Where things are on GitHub's page. GitHub can change this at any time, so
// every lookup may come back empty and the side panel still shows everything.
export interface PullPage { repo: string; pr: number }

export function pullPage(url: string): PullPage | null {
  const m = /^https:\/\/github\.com\/([\w.-]+\/[\w.-]+)\/pull\/(\d+)(?:[/?#]|$)/.exec(url);
  return m ? { repo: m[1]!, pr: Number(m[2]) } : null;
}
export const reportUrl = (p: PullPage, file: string): string => `https://github.com/${p.repo}/raw/refs/heads/antt/pr-${p.pr}/${file}`;

/** GitHub names each file's diff after the SHA-256 of its path. */
export async function diffId(path: string): Promise<string> {
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(path));
  return `diff-${[...new Uint8Array(hash)].map(b => b.toString(16).padStart(2, "0")).join("")}`;
}

/** The table row for a line on the new side of the diff. */
export function rowFor(doc: Document, id: string, line: number): HTMLTableRowElement | null {
  const byId = doc.getElementById(`${id}R${line}`)?.closest("tr");
  if (byId) return byId as HTMLTableRowElement;
  const file = doc.getElementById(id);
  if (!file) return null;
  for (const cell of file.querySelectorAll<HTMLElement>(`[data-line-number="${line}"]`)) {
    const side = cell.dataset.diffSide ?? (cell.classList.contains("blob-num-deletion") ? "left" : cell.classList.contains("blob-num-addition") ? "right" : null);
    const row = cell.closest("tr");
    if (!row || side === "left") continue;
    // An unchanged line shows both numbers. The new side is the last one.
    const numbers = [...row.querySelectorAll<HTMLElement>("[data-line-number]")];
    if (side === "right" || numbers.at(-1) === cell) return row as HTMLTableRowElement;
  }
  return null;
}

export const OURS = "data-antt";
/** Puts a card in its own row under the line. Returns false if it's there already. */
export function putUnder(row: HTMLTableRowElement, key: string, card: HTMLElement): boolean {
  for (let r = row.nextElementSibling; r?.hasAttribute(OURS); r = r.nextElementSibling) if (r.getAttribute(OURS) === key) return false;
  const doc = row.ownerDocument, tr = doc.createElement("tr"), td = doc.createElement("td");
  td.colSpan = Math.max(1, [...row.cells].reduce((n, c) => n + c.colSpan, 0));
  tr.setAttribute(OURS, key); td.append(card); tr.append(td);
  let last: Element = row;
  while (last.nextElementSibling?.hasAttribute(OURS)) last = last.nextElementSibling;
  last.after(tr);
  return true;
}
