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
| `server` | The page flickers as it loads. | What a server draws matches the first page in the browser. |
| `leftovers` | The page slows down each time a panel opens. | Every listener on the page and every interval is gone once the component is. |

When one doesn't fit a component, say why: `except: { focus: "the page moves on to the next step" }`. The report lists it.

## Limits

- Three acts deep. Every order of one and two acts is always tried. Orders of three stop at 1,000 runs from each start, and the report then says how far it got.
- Time only passes when an act says `p.wait(ms)`. Network calls need a stand-in, given through props.
- An act whose part isn't on the page is skipped.

## What only a browser can check

These run in Chromium, through the same contract:

| Written as | Says |
| --- | --- |
| `browser: { draggable: ["thumb"] }` | A finger can drag it, and the page doesn't take the drag as scrolling |
| `browser: { centered: { dot: "ring" }, zooms: [1, 1.25, 1.5, 2] }` | Its drawn pixels sit in the middle of the other part, at each zoom |
| `layout: { …, promises: { oneLine: s => s.lines("title") === 1 } }` | Its text takes that many lines at every width, in the real font |

**These three are written and have never been run.**
