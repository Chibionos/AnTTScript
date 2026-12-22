import { order } from "anttscript";

export interface Item { readonly name: string; readonly cents: number }
export const byPrice = (a: Item, b: Item): number => a.cents - b.cents;
export const byName = (a: Item, b: Item): number => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0);
order<Item>("byPrice", byPrice);
order<Item>("byName", byName);
