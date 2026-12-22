import { ensures, keeps } from "anttscript";

export interface Store { readonly order: readonly string[]; readonly text: { readonly a?: string; readonly b?: string } }
keeps<Store>({
  noRepeats: s => new Set(s.order).size === s.order.length,
  allThere: s => s.order.every(id => id === "a" || id === "b") && s.order.every(id => s.text[id as "a" | "b"] !== undefined),
});
/** What the store means: a plain list. Promises talk about this, and it never ships. */
const list = (s: Store): string[] => s.order.map(id => s.text[id as "a" | "b"]!);

export function removeTodo(s: Store, id: "a" | "b"): Store {
  ensures<Store>({ restStays: r => JSON.stringify(list(r)) === JSON.stringify(s.order.filter(x => x !== id).map(x => s.text[x as "a" | "b"])) });
  const { [id]: _gone, ...text } = s.text;
  return { order: s.order, text }; // The list still points at it.
}
