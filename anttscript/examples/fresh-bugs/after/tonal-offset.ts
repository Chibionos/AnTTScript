import { ensures } from "anttscript";

export interface Offsets { readonly light?: number; readonly dark?: number }
/** How much lighter and darker the two shades of a color are. */
export function offsets(given: Offsets, base: number): { light: number; dark: number } {
  ensures<{ light: number; dark: number }>({ whatIsGivenIsUsed: r => (given.light === undefined || r.light === given.light) && (given.dark === undefined || r.dark === given.dark) });
  return { light: given.light ?? base, dark: given.dark ?? base * 1.5 };
}
