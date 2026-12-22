import { keeps } from "anttscript";

export interface Combobox { readonly open: boolean; readonly highlighted: 0 | 1 | 2 | null }
keeps<Combobox>({ nothingHighlightedWhenClosed: c => c.open || c.highlighted === null });

export const closed: Combobox = { open: false, highlighted: null };
export function press(c: Combobox, key: "down" | "escape" | "click"): Combobox {
  switch (key) {
    case "click": return { ...c, open: true };
    case "escape": return { ...c, open: false };
    case "down": return { open: true, highlighted: c.highlighted === null ? 0 : c.highlighted === 0 ? 1 : 2 };
  }
}
