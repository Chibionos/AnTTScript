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
law("nextThenBack", (m: Menu) => m.rows.length < 2 || back(next(m)).at === m.at);
```

Use `law` for something that ties several calls together, and `order<Row>("byAge", compare)` for a comparison that sorts. `law`, `order` and `keeps` can sit in a file of their own beside the code.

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

The checker tries every order of up to three acts from each start. About eight acts fit. With more, it still tries every order of two, and says how many orders of three it reached. Then split the acts over two contract files, such as `Name.keys.contract.ts`.

A component that is controlled, so its parent holds the value, needs a small parent in the contract file that keeps it. Otherwise nothing it reports ever comes back.

A person can `press`, `type`, `paste`, `key`, `focus`, `hover` and `wait`. `key("Enter", { composing: true })` is a key that belongs to an input method, and `{ held: true }` one that repeats. A page can tell `has`, `count`, `text`, `texts`, `value`, `checked`, `disabled`, `attr`, `focused` and `absent`. `calls` sees every function in the props, whatever its name. Rules also get the name of the start they are in: `keeps` as the third argument, `calls` as the second.

 Find a part by its `data-part`, by a selector that starts with `#`, `.` or `[` (the page is `#root`, so `#root tbody tr` works), or by the name a screen reader gives it. Always include an empty start and one act that changes props, since many bugs live there.

With only `starts` and `acts` it already watches for repeated ids, labels that point nowhere, focus lost to the page or left on something disabled, errors, failed promises that nobody handles, work done twice in Strict Mode, state lost when hidden and shown, a first page that differs from the server's, and listeners left behind. If one doesn't apply, say why in `except`.

In a Next.js app this works on client components. `router.push`, `router.replace` and server actions show up in `calls` by those names, and a server action never answers.

## Not checked

A rule that never met its case comes back as **not checked**, with the part that never ran or was never on the page. `page => !page.has("menu") || page.focused("menu")` says nothing while no act opens the menu. Don't drop the guard to make it go away. Add the act that brings the case up, add a `p.wait(300)` when a popup needs time, or correct the name of the part. When something must never be on the page, say `page.absent("menu")`.

An act that could never be done is listed too. Usually the name is wrong, or nothing opened what it is in.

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

After you fix a finding that is in the baseline, run `npx antt rules --write-baseline` to drop its line. Check with `git diff` that lines were only taken out.

## Taste, and what a browser has to say

`antt check` ends by saying how each promise was verified. **Not verified** means that nothing has run it yet, so never report it as passing.

Never run `antt taste approve`, and never write `antt.evidence.json` by hand. An approval is a person's word. When `antt check` ends with 3, tell the person which look to open and what the contract says about it, and leave the decision to them. When they reject something, offer to keep the screen and their reason with `antt taste add`. Read `antt.taste/examples.json` before you design something new: the reasons there are what this team likes.

## When it isn't worth it

A small component with thorough tests gains little from a contract. In our own trial, agents did as well without this skill on three tasks, and were faster. A contract pays when others will change the component later, when it has many states, or when a bug needs an order nobody thought of.

## What it can't tell you

- `life` runs in jsdom, which has no layout, real scrolling, touch or fonts. It can't see sizes, overlap or color.
- `looks`, `styles`, `layout` and `browser` need Playwright's Chromium. Without it they are reported as not checked.
- It can't tell whether a design is good, whether text is right, or what a person wanted.
- It loads and runs the project's own components. Don't run it on code you wouldn't run.
