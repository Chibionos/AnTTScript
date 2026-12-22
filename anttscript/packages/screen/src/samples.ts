import type { Screen } from "./format.ts";

/** The screen the demo opens with. */
export const goodScreen: Screen = {
  version: 1,
  root: {
    type: "stack", padding: 24, gap: 20, background: "surface", children: [
      { type: "text", text: "Ready when you are", size: 28, color: "text", strong: true },
      { type: "stack", gap: 10, padding: 16, background: "panel", radius: 14, children: [
        { type: "text", slot: "items", size: 16, color: "text" },
        { type: "text", slot: "fee", size: 16, color: "muted" },
        { type: "text", slot: "total", size: 20, color: "text", strong: true },
      ] },
      { type: "row", gap: 12, stackBelow: 480, children: [
        { type: "button", slot: "pay", size: 17, height: 52, background: "primary", color: "onPrimary", radius: 12, fill: true },
        { type: "button", slot: "cancel", size: 17, height: 52, background: "quiet", color: "onQuiet", radius: 12, fill: true },
      ] },
    ],
  },
};

/** "Put everything on one line": fine on a laptop, cut off on a phone. */
export const oneRowScreen: Screen = {
  version: 1,
  root: { type: "stack", padding: 16, gap: 16, background: "surface", children: [
    { type: "text", slot: "items", size: 16, color: "text" },
    { type: "text", slot: "total", size: 20, color: "text", strong: true },
    { type: "row", gap: 8, align: "center", children: [
      { type: "text", slot: "fee", size: 16, color: "muted" },
      { type: "button", slot: "pay", size: 17, height: 52, background: "primary", color: "onPrimary", radius: 12 },
      { type: "button", slot: "cancel", size: 17, height: 52, background: "quiet", color: "onQuiet", radius: 12 },
    ] },
  ] },
};
