// A box that is on screen only while nobody points at it, focuses it or turns on dark mode.
import { createElement } from "react";
import { contract } from "anttscript";

const Box = (_: object) => createElement("div", null, createElement("button", { "data-part": "button" }, "Press"), createElement("div", { "data-part": "box", style: { width: 50 } }, "Box"));
export const css = `[data-theme=dark] [data-part=box],[data-part=button]:hover~[data-part=box],[data-part=button]:focus~[data-part=box]{margin-left:3000px}`;
export default contract(Box, {
  looks: {
    plain: { props: {}, width: 320 },
    themes: { props: {}, width: 320, themes: ["light", "dark"] },
    pointed: { props: {}, width: 320, hover: "button" },
    focused: { props: {}, width: 320, focus: "button" },
    after: { props: {}, width: 320 },
  },
  layout: { width: [320, 400], promises: { boxVisible: s => s.inside("box") } },
});
