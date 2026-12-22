import { ensures } from "anttscript";

/** What an avatar shows when its picture is missing. */
export function letter(name: string): string | undefined {
  ensures<string | undefined>({ aWholeCharacter: r => r === undefined || r === Array.from(name)[0] });
  return [...name][0];
}
