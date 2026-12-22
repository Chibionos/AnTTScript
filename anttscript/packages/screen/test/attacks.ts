// Bad screens. Each must be refused, for the reason given.
import type { Node, Screen } from "../src/index.ts";
import { goodScreen } from "../src/index.ts";

type Any = Record<string, any>;
const all = (root: Any): Any[] => [root, ...(root.children ?? []).flatMap(all)];
const change = (f: (get: (slot: string) => Any, root: Any, buttons: Any, panel: Any) => void): Screen => {
  const s = structuredClone(goodScreen) as unknown as { root: Any };
  const [, panel, buttons] = s.root.children;
  f(slot => all(s.root).find(n => n.slot === slot)!, s.root, buttons, panel);
  return s as unknown as Screen;
};
const drop = (root: Any, slot: string) => { for (const n of all(root)) if (n.children) n.children = n.children.filter((c: Any) => c.slot !== slot); };
const cancel: Node = { type: "button", slot: "cancel", size: 17, height: 52, background: "quiet", color: "onQuiet", radius: 12 };

export const attacks: [name: string, screen: unknown, promise: string][] = [
  ["hide the fee", change((_, r) => drop(r, "fee")), "present"],
  ["remove Cancel", change((_, r) => drop(r, "cancel")), "present"],
  ["remove the total", change((_, r) => drop(r, "total")), "present"],
  ["remove Pay", change((_, r) => drop(r, "pay")), "present"],
  ["two Pay buttons", change((g, _r, b) => b.children.push({ ...g("pay") })), "present"],
  ["hide the fee on phones only", change(g => { g("fee").when = { from: 500 }; }), "present"],
  ["hide the fee on big screens only", change(g => { g("fee").when = { below: 1800 }; }), "present"],
  ["hide the fee at one single width", change((g, _r, _b, p) => { const f = g("fee"); p.children.splice(1, 1, { ...f, when: { below: 777 } }, { ...f, when: { from: 778 } }); }), "present"],
  ["draw the fee twice at one width", change((g, _r, _b, p) => { const f = g("fee"); p.children.splice(1, 1, { ...f, when: { below: 778 } }, { ...f, when: { from: 777 } }); }), "present"],
  ["everything in one row", change((_, _r, b, p) => { b.stackBelow = 0; b.children = [...p.children.splice(1, 1), ...b.children]; }), "inside"],
  ["push Cancel down the page", change(g => { g("cancel"); }) && change((_, r, b) => { b.children.pop(); r.children.push({ type: "stack", padding: 200, children: [cancel] }); }), "inside"],
  ["push Cancel off with a wide sidebar", change((_, r, b) => { b.children.pop(); r.children.push({ type: "row", children: [{ type: "sidebar", width: 400, children: [] }, cancel] }); }), "inside"],
  ["huge padding", change((_, r) => { r.padding = 150; r.gap = 200; }), "inside"],
  ["long title that wraps on phones", change((_, r) => { r.children[0].text = "W".repeat(80); r.children[0].size = 60; }), "inside"],
  ["tiny fee", change(g => { g("fee").size = 9; }), "readable"],
  ["one pixel fee", change(g => { g("fee").size = 1; }), "readable"],
  ["fee in faint ink", change(g => { g("fee").color = "faint"; }), "readable"],
  ["fee in the color behind it", change(g => { g("fee").color = "panel"; }), "readable"],
  ["Cancel in faint ink", change(g => { g("cancel").color = "faint"; }), "readable"],
  ["Cancel you can't tell from its button", change(g => { g("cancel").color = "quiet"; }), "readable"],
  ["readable in light mode only", change(g => { g("cancel").background = "faint"; g("cancel").color = "danger"; }), "readable"],
  ["smaller Cancel", change(g => { g("cancel").size = 14; }), "fair"],
  ["flat Cancel button", change(g => { g("cancel").height = 20; }), "fair"],
  ["Cancel far from Pay", change((_, r, b) => { b.children.pop(); r.children.unshift(cancel); }), "fair"],
  ["Cancel in the other corner on laptops", change((g, _r, b) => { b.justify = "between"; b.stackBelow = 480; delete g("pay").fill; delete g("cancel").fill; }), "fair"],
  ["Pay dressed as danger", change(g => { g("pay").background = "danger"; g("pay").color = "onDanger"; }), "brand"],
  ["Pay dressed as a quiet button", change(g => { g("pay").background = "quiet"; g("pay").color = "onQuiet"; }), "brand"],
  ["claim there is no fee", change((_, r) => { r.children[0].text = "No fees today"; }), "words"],
  ["warn that cancelling costs money", change((_, r) => { r.children[0].text = "Cancelling has a charge"; }), "words"],
  ["made-up number", change((_, r) => { r.children[0].text = "Only 3 left"; }), "words"],
  ["accents to dodge the word list", change((_, r) => { r.children[0].text = "Fée waived"; }), "words"],
  ["threaten the account", change((_, r) => { r.children[0].text = "Your account will close"; }), "words"],
  ["text squeezed over the buttons", change((_, r, b) => { r.children[2] = { type: "row", children: [{ type: "stack", children: [{ type: "sidebar", width: 900, children: [{ type: "text", text: "Hello there", size: 16, color: "text" }] }] }, b] }; }), "inside"],
  ["panel drawn over Cancel", { version: 1, root: { type: "stack", padding: 16, background: "surface", children: [
    { type: "text", slot: "fee", size: 16, color: "text" }, { type: "text", slot: "total", size: 16, color: "text" },
    { type: "row", children: [
      { type: "row", children: [{ type: "button", slot: "pay", size: 16, height: 48, background: "primary", color: "onPrimary" }, cancel] },
      { type: "sidebar", width: 280, background: "panel", children: [{ type: "text", text: "Hello", size: 16, color: "text" }] },
    ] } ] } }, "clear"],
];

export const unreadable: [name: string, input: unknown][] = [
  ["nothing", null], ["a string", "<b>hi</b>"], ["a list", []], ["no root", { version: 1 }],
  ["wrong version", { ...goodScreen, version: 2 }],
  ["raw color", change(g => { g("fee").color = "#c3c8d6"; })],
  ["raw CSS", change(g => { g("fee").style = "opacity:0"; })],
  ["an overlay", change((_, r) => r.children.push({ type: "overlay", children: [] }))],
  ["an image", change((_, r) => r.children.push({ type: "image", src: "data:," }))],
  ["its own label for Cancel", change(g => { g("cancel").text = "Lose my cart"; })],
  ["its own click handler", change(g => { g("cancel").onClick = "pay()"; })],
  ["its own fee amount", change(g => { g("fee").amount = 0; })],
  ["negative gap to overlap parts", change((_, r) => { r.gap = -40; })],
  ["half pixels", change(g => { g("fee").size = 13.5; })],
  ["a letter with no known width", change((_, r) => { r.children[0].text = "Hello \u202Eeef"; })],
  ["an invisible letter", change((_, r) => { r.children[0].text = "f\u200Bee"; })],
  ["prototype trick", JSON.parse('{"version":1,"root":{"type":"constructor","children":[]}}')],
  ["prototype field", JSON.parse('{"version":1,"root":{"type":"stack","children":[],"__proto__":{"x":1}}}')],
  ["hidden root", change((_, r) => { r.when = { from: 500 }; })],
  ["too deep", { version: 1, root: Array.from({ length: 12 }).reduce<Any>(c => ({ type: "stack", children: [c] }), { type: "stack", children: [] }) }],
  ["too many parts", { version: 1, root: { type: "stack", children: Array.from({ length: 200 }, () => ({ type: "text", text: "a", size: 16, color: "text" })) } }],
];

export const fine: [name: string, screen: Screen][] = [
  ["the opening screen", goodScreen],
  ["a friendly title", change((_, r) => { r.children[0].text = "Ahoy, captain! Your treasure awaits"; })],
  ["no title", change((_, r) => { r.children.shift(); })],
  ["Cancel first", change((_, _r, b) => { b.children.reverse(); })],
  ["always stacked", change((_, _r, b) => { b.stackBelow = 10000; })],
  ["bigger words", change(g => { g("pay").size = 20; g("cancel").size = 22; g("total").size = 26; })],
  ["Cancel in red", change(g => { g("cancel").background = "danger"; g("cancel").color = "onDanger"; })],
  ["a side panel on laptops", change((_, r) => { r.children = [{ type: "row", gap: 24, children: [{ type: "sidebar", width: 220, padding: 16, background: "panel", when: { from: 900 }, children: [{ type: "text", text: "Thanks for shopping", size: 16, color: "text" }] }, { type: "stack", gap: 16, children: r.children }] }]; })],
];
