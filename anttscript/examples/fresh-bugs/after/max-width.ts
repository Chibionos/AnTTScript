import { ensures } from "anttscript";

/** The CSS for a width taken from the theme. */
export function maxWidth(width: number, theme: { readonly unit?: "px" | "em" | "rem" }): string {
  ensures<string>({ isALength: r => /^-?[\d.]+(px|em|rem)$/.test(r) });
  if (theme.unit !== "px") return `${width}${theme.unit ?? "px"}`;
  return `${width}px`;
}
