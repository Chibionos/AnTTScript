// Each good part has a bad one beside it.
import { createElement } from "react";
import { contract } from "anttscript";

const h = (part: string, children?: unknown) => createElement("div", { "data-part": part, key: part, className: part }, children as string);
const Board = (_: object) => createElement("div", null, h("short", "May"), h("long", "September and October"), h("ring", [h("dot"), h("offDot")]), h("held"), h("slippery"));
export const css = `.short,.long{width:80px;font-size:16px}.ring{position:relative;width:20px;height:20px;background:#ddd}.dot,.offDot{position:absolute;width:8px;height:8px;background:#000;inset:0;margin:auto}.offDot{margin:3px 0 0 3px;background:#c00}
.held,.slippery{width:200px;height:40px;background:#eee}.held{touch-action:none}body{min-width:3000px}`;
export default contract(Board, {
  looks: { plain: { props: {}, width: 400 } },
  layout: { width: [400, 402], promises: { shortFits: s => s.lines("short") === 1, longFits: s => s.lines("long") === 1 } },
  browser: { draggable: ["held", "slippery"], centered: { dot: "ring", offDot: "ring" } },
});
