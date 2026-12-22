import { order } from "anttscript";

export interface Item { readonly name: string; readonly cents: number }
export const byPrice = (a: Item, b: Item): number => (a.cents > b.cents ? 1 : -1); // Equal prices swap places on every sort.
export const byName = (a: Item, b: Item): number => (a.name > b.name ? 1 : -1);
order<Item>("byPrice", byPrice);
order<Item>("byName", byName);
