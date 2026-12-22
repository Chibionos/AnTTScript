import { contract } from "anttscript";
import { Combobox } from "./Combobox.tsx";

export default contract(Combobox, {
  life: {
    starts: { fruit: { label: "Fruit", options: ["Apple", "Pear"], onPick: () => {} }, empty: { label: "Fruit", options: [], onPick: () => {} } },
    acts: {
      click: p => p.press("Fruit"),
      down: p => { p.focus("Fruit"); p.key("ArrowDown"); },
      escape: p => { p.focus("Fruit"); p.key("Escape"); },
      enter: p => { p.focus("Fruit"); p.key("Enter"); },
      pickPear: p => p.press("Pear"),
    },
    keeps: {
      opensWithNothingHighlighted: (page, acts) => acts.at(-2) !== "escape" || acts.at(-1) !== "click" || page.attr("Fruit", "aria-activedescendant") === null,
    },
    calls: { picksRealOptions: log => log.every(c => ["Apple", "Pear"].includes(c.args[0] as string)) },
  },
});
