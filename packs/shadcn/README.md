# Promises for shadcn/ui

shadcn/ui's components are yours to change, so no test of shadcn's covers your copy. This does.

```sh
npx shadcn@latest add Chibionos/AnTTScript/shadcn-promises
node antt/shadcn/antt.mjs
```

It finds your components through `components.json`, draws each one the way the docs do, and uses it with a keyboard and a mouse in every short order. It adds five files in `antt/shadcn` and three development packages (esbuild, jsdom and a copy of TypeScript). It changes no component, and nothing goes to your visitors.

You need Node 22.18 and React 18 or newer. It takes about a minute for 30 components.

## A break, or a change you meant?

You're meant to edit these files, so a difference from shadcn is not a mistake. The pack tells them apart in three ways:

1. **It knows what shadcn's did.** Your file is compared with every version shadcn has ever had, leaving out classes, icons and marks for styling. So it can say whether what your copy *does* was changed, however different it looks.
2. **It says whose a finding is.**
   - *Broken since your copy was changed:* shadcn's own copy keeps this.
   - *Broken in shadcn's own copy too:* with the number of the report at shadcn.
   - *Broken as it came:* the file is as it was, so look at the packages under it.
3. **It separates promises from choices.** "Escape closes it" is a promise. "Ctrl+B opens the sidebar" is shadcn's choice, so a difference is told once and never fails.

When a finding is what you want, put it aside with the reason. From then on only new ones fail:

```sh
node antt/shadcn/antt.mjs --accept "our dialogs ask before they close"
```

It ends with 0 when everything was kept, 1 when something broke, and 2 when nothing could be checked.

## What it holds

Accordion, alert dialog, calendar, checkbox, collapsible, combobox, command, dialog, drawer, dropdown menu, field, form, input group, one-time code, pagination, popover, progress, radio group, select, sheet, sidebar, slider, switch, tabs, toggle, toggle group and tooltip. [Every promise, in words](promises.jsx).

For each one it also watches that no id is used twice, that labels point at something, that the focus isn't lost, that nothing throws, that Strict Mode changes nothing, and that a server and a browser draw the same first page.

## What we know so far

| Tried on | What it said |
| --- | --- |
| shadcn's own copies on Radix, 26 components | 7 findings. All 7 were already reported to shadcn |
| shadcn's own copies on Base UI, 26 components | 8 findings. All 8 were already reported to shadcn |
| 12 edits that break something | 12 found, and blamed on the edit |
| 12 edits made on purpose | None called a break |

We wrote the promises after reading the components, and the 24 edits ourselves, so this shows that the pack works. It doesn't show how many of a real team's mistakes it finds. A trial on open source apps comes next.

## What it can't tell you

- It runs in a simulated page, not in a browser. It can't see sizes, colors, scrolling, animation or touch.
- It tries your copy as the docs use it. It doesn't look at the places in your app that use it.
- A component that needs something of your app's around it, such as a provider, may not draw by itself. That is reported as not checked.
- It leaves out the carousel, the questionnaire, the context menu, the menubar, the hover card, the navigation menu and the parts that only have looks. It covers the combobox and the command dialog in part.
- Passing it isn't a proof, and it isn't an accessibility audit.

It loads and runs your components, so don't run it on code you wouldn't run.
