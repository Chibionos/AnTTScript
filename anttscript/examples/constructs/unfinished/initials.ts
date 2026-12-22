import { ensures, todo } from "anttscript";

/** The letters in an avatar. */
export function initials(name: string): string {
  ensures<string>({ short: r => r.length <= 2, letters: todo });
  return name.split(" ").map(w => w.charAt(0)).join("").slice(0, 2).toUpperCase();
}
