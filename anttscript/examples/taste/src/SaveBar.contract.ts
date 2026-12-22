import { contract } from "anttscript";
import { SaveBar } from "./SaveBar.tsx";

export default contract(SaveBar, {
  looks: { short: { props: { note: "2 changes", onSave: () => {}, onDiscard: () => {} }, width: 480 } },
  layout: { width: [320, 1280], promises: { saveVisible: s => s.inside("save") && !s.covered("save") } },
  taste: { calm: "Nothing shouts, and Save is still the first thing you see" },
});
