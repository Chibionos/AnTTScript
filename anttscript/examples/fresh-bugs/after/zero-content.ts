import { ensures } from "anttscript";

/** The text under a spinner, or null when there is none to show. */
export function description(given: string | number | null): string | null {
  ensures<string | null>({ numbersAreShown: r => typeof given !== "number" || r === String(given) });
  return given !== null && given !== "" ? String(given) : null;
}
