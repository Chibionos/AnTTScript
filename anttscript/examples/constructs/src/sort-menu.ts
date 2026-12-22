import { ensures, exact } from "anttscript";

export type Sort = "newest" | "cheapest";
/** A menu gives back text, and an old link can hold any text at all. */
export function readSort(text: string): Sort {
  exact();
  ensures<Sort>({ known: r => r === "newest" || r === "cheapest" });
  return text === "cheapest" ? text : "newest";
}
