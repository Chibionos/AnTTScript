import { ensures } from "anttscript";

export interface Player { readonly name: string; readonly points: number }
/** `players` is only borrowed: another part of the page is showing the same list. */
export function ranked(players: Player[]): Player[] {
  ensures<Player[]>({ sorted: r => r.every((p, i) => i === 0 || r[i - 1]!.points >= p.points) });
  return players.toSorted((a, b) => b.points - a.points);
}
