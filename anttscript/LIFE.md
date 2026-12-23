<!-- Written by guide/life.ts after it ran the example. -->
# A component over time

Most UI bugs need an order: open, close, open again. A test tries the orders someone thought of. `life` names what a person can do, and the checker tries every order of up to three acts from each start.

It runs in jsdom, so it needs no browser. It can't see sizes, color, scrolling or touch.

## Example

In [`Combobox.contract.ts`](examples/life/src/Combobox.contract.ts):

```ts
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
```

**The bug:** Escape closes the list and keeps the highlight. The next click opens it with a row already chosen, and Enter picks it.

What the checker says about [the broken one](examples/life/broken/Combobox.tsx):

```text
after down, escape, click: opensWithNothingHighlighted is broken
```

Every single step is right, and only that order shows it.

## Held with nothing written

| Rule | The bug when it's broken | What is looked at |
| --- | --- | --- |
| `ids` | A label opens the wrong box, since two share an id. | Each id is on one element. |
| `references` | A screen reader says nothing, because the description was removed. | `aria-labelledby`, `aria-describedby`, `aria-controls`, `aria-activedescendant` and `for` name something that is there. A closed popup is allowed for `aria-controls`. |
| `focus` | After "Delete", the keyboard starts again at the top of the page. | When the focused element goes away, the focus moves somewhere. |
| `errors` | The page goes blank on the third click. | Nothing throws, and React logs no error. |
| `twice` | One click saves twice in Strict Mode. | Strict Mode makes the same calls through the props. |
| `hidden` | A panel that was hidden plays its first animation again, or loses its text. | React's `Activity` hides it and shows it, and the page is the same. This needs React 19.2, and older versions leave it out of the report. |
| `server` | The page flickers as it loads. | What a server draws matches the first page in the browser. The clock says noon on January 1, 2026 on the server, and a second and a half later in the browser. |
| `leftovers` | The page slows down each time a panel opens. | Every listener on the page and every interval is gone once the component is. One listener that a package shares from its first use on is fine, and React's own don't count. |

When one doesn't fit a component, say why: `except: { focus: "the page moves on to the next step" }`. The report lists it.

## Limits

- Three acts deep. Every order of one and two acts is always tried. Orders of three stop at 1,000 runs from each start, and the report then says how far it got.
- A fiftieth of a second passes after each act. More time only passes when an act says `p.wait(ms)`. Network calls need a stand-in, given through props.
- An act whose part isn't on the page, is disabled, or sits under an open dialog is skipped. When that happens every time, the act is reported as not checked.
- `page.has` also finds a part that is there and hidden. Some libraries keep a closed list on the page that way.

## A case that never came up

`page => !page.has("menu") || page.focused("menu")` holds all day for a menu that never opens. So the checker notes which parts of a rule ran, and which parts of the page it asked about. When some never did, the promise is **not checked**, and `antt check` ends with 2:

```text
– Menu.contract.tsx:4  Menu: focusInside  not checked
    it asks about "menu", and that was never on the page. If it should never be there, say page.absent("menu")
```

Add the act that opens it, or fix the act that should have. `page.absent("alert")` is for what must never be there.

This says that the case came up at least once. It doesn't say that every kind of case did.

## Next.js

Components that use Next.js load without its build. `next/link`, `next/navigation`, `next/router`, `next/image`, `next/dynamic`, `next/form`, `next/script`, `next/head` and `next/font` have stand-ins. A link or a router changes the address and notes where it went, so `calls` sees `router.push("/cart")`. A server action is noted as a call and never answers. An `async` Server Component can't be checked here.

Settings whose names start with `NEXT_PUBLIC_` or `VITE_` are read from the project's `.env` files. Others can be given in `antt.config.json`, as `env`.

## What only a browser can check

These run in Chromium, through the same contract:

| Written as | Says |
| --- | --- |
| `browser: { draggable: ["thumb"] }` | A finger can drag it, and the page doesn't take the drag as scrolling |
| `browser: { centered: { dot: "ring" }, zooms: [1, 1.25, 1.5, 2] }` | Its drawn pixels sit in the middle of the other part, at each zoom |
| `layout: { …, promises: { oneLine: s => s.lines("title") === 1 } }` | Its text takes that many lines at every width, in the real font |

**These three are written and have never been run.**
