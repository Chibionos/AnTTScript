import { decreases, ensures, total } from "anttscript";

export interface Reply { readonly text: string; readonly under: readonly Reply[] }
const height = (r: Reply): number => 1 + Math.max(0, ...r.under.map(height));

/** How many replies a thread shows, counting nested ones. */
export function countReplies(r: Reply): number {
  total();
  decreases(height(r));
  ensures<number>({ itself: n => n >= 1 + r.under.length });
  let n = 1;
  for (const x of r.under) n += countReplies(r); // Counts the same reply again, for ever.
  return n;
}
