---
name: anttscript
description: Check React components with AnTTScript in a project that has antt.config.json or the anttscript packages. Use when you add or change a component, fix a UI bug, write or review a *.contract.ts file, or when `antt check` or `antt rules` reports a finding. It covers which promises are worth writing, how to write them, and how to fix a failure without weakening the promise.
---

# AnTTScript

AnTTScript checks UI code in two ways. **Built-in rules** read any React, TypeScript or CSS file and need nothing written. **Promises** are lines you write about one function or component, and the checker tries to break them.

Checked means tried on many small cases. It is not a proof, and you must not call it one.

## The loop

1. Before you change anything, run `npx antt rules <folder>` on the folder you will touch. Note what it already says.
2. Make the change.
3. If the change fixes a bug or holds state, write one promise that the old code breaks. Run it against the old code first (`git stash` or a copy) and see it fail. A promise you never saw fail tells you nothing.
4. Run `npx antt check <folder>`. Read the case it prints, and fix the component.
5. Report what was checked, what was not checked, and anything you set aside with its reason.

`antt check` ends with 0 when everything was kept, 1 when something broke, 2 when something couldn't be checked, and 3 when a changed picture waits for a person. Treat 2 as unfinished, never as a pass.

## Which promises are worth writing

Write a promise when a person would notice the bug and a type can't rule it out. Good ones, in the order they tend to pay:

- **State that has to agree.** The selected row exists, the highlight clears on close, a total equals its lines. Use `keeps` on the type, or `life.keeps` on the component.
- **What a component calls.** It saves once, never after cancel, only with a real option. Use `calls`.
- **Edges of lists and numbers.** Empty, one item, zero, the last page. Use `requires` and `ensures`.
- **Layout that breaks at some width.** Use `layout`, which needs Chromium.

Leave out promises that repeat the code, that the type already says, or that no change would ever break. Two good promises beat ten weak ones. A label, a color choice or static text needs none.

## Writing them

A function or its data, in the same file:

```ts
import { ensures, keeps, requires } from "anttscript";

keeps<Menu>({ onARow: m => m.at === null || (0 <= m.at && m.at < m.rows.length) });

export function next(m: Menu): Menu {
  requires(m.rows.length > 0);
  ensures<Menu>({ moves: r => r.at !== m.at || m.rows.length === 1 });
  // ...
}
```

A component over time, in `Name.contract.ts` beside it. This needs `jsdom` and no browser:

```ts
import { contract } from "anttscript";
import { Combobox } from "./Combobox.tsx";

export default contract(Combobox, {
  life: {
    starts: { fruit: { options: ["Apple", "Pear"], onPick: () => {} }, empty: { options: [], onPick: () => {} } },
    acts: {
      open: p => p.press("Fruit"),
      down: p => { p.focus("Fruit"); p.key("ArrowDown"); },
      escape: p => { p.focus("Fruit"); p.key("Escape"); },
      fewer: { props: { options: ["Apple"] } },
    },
    keeps: { highlightIsReal: page => page.attr("Fruit", "aria-activedescendant") === null || page.has("[role=option]") },
    calls: { picksRealOptions: log => log.every(c => ["Apple", "Pear"].includes(c.args[0] as string)) },
  },
});
```

The checker tries every order of up to three acts from each start. Find a part by its `data-part`, by a selector that starts with `#`, `.` or `[`, or by the name a screen reader gives it. Always include an empty start and one act that changes props, since many bugs live there.

With only `starts` and `acts` it already watches for repeated ids, labels that point nowhere, focus lost to the page, errors, work done twice in Strict Mode, state lost when hidden and shown, a first page that differs from the server's, and listeners left behind. If one doesn't apply, say why in `except`.

## Reading a failure

```text
✗ Combobox.contract.ts:5  Combobox from "fruit": opensWithNothingHighlighted  broken
    after down, escape, click: the page is then <div>…
```

It gives the shortest order of acts that broke the promise. Repeat those acts in your head against the code and find the line that let it happen.

Then fix the component. **Don't** make the check pass by:

- deleting the promise, narrowing it to the cases that work, or removing the start or act that failed
- adding `requires` for an input that callers really send
- adding `except`, `antt-ignore`, `off`, `todo` or a new baseline to hide a true finding

Change the promise only when it says something the product never meant. Say so to the person, with the case that showed it.

## A finding from a built-in rule

`npx antt rules --list` explains each one. The rules read code without running it, so a finding is a likely bug. Open the code and decide:

- True: fix it.
- Not true here: put `// antt-ignore <rule>: <reason>` on the line above, with a reason that someone else can check.

Don't run `--write-baseline` to clear findings you caused. It is for the day the project starts.

## What it can't tell you

- `life` runs in jsdom, which has no layout, real scrolling, touch or fonts. It can't see sizes, overlap or color.
- `looks`, `styles`, `layout` and `browser` need Playwright's Chromium. Without it they are reported as not checked.
- It can't tell whether a design is good, whether text is right, or what a person wanted.
- It loads and runs the project's own components. Don't run it on code you wouldn't run.
