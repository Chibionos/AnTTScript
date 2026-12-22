<!-- Written by examples/real-bugs/build.ts after it ran every copy. Edit bugs.ts instead. -->
# Would it have caught real bugs?

We took 40 bug fixes from four open source projects. For 13 of them, a promise about what the code is for finds the bug in a small copy, and passes once it's fixed. We had said that at least 10 would make this worth going on with.

## What this doesn't show

- **We knew the answers.** We read each fix before writing its promise. So this shows that a promise can find the bug, not that someone would have written it in time.
- **These are small copies.** We wrote each one ourselves, to hold the same mistake in a few lines. The checker hasn't been run on these projects' own code, and most of it would need splitting into plain functions first.
- **Nothing here is proved.** The checker tried small cases.

## How the 40 were picked

We fixed the rule before looking at any bug. In each project, we took the ten newest commits on the main branch, on December 22, 2026, whose first line has "fix", "fixes" or "fixed" and which change a component's code or styles. Tests, stories, docs, build files and translations don't count. Merge commits are left out.

That also brings in spelling and type fixes. Without those there are 34.

## What came out

| | Fixes |
| --- | --- |
| Caught by a promise about what the code is for | 13 |
| A promise could find it, but you'd likely write that one only after meeting the bug | 5 |
| Only a real browser shows it: drawing, focus or touch | 9 |
| Spread over several parts, or over time | 7 |
| TypeScript's own job | 4 |
| Spelling | 2 |

Every project already used TypeScript's strict mode, and had tests. In the copies, TypeScript accepts both the bug and the fix, with this repo's settings, which are stricter than that.

```sh
npx antt check examples/real-bugs/before   # each bug, with the case that shows it
npx antt check examples/real-bugs/after    # all kept
```

## The caught ones

| The bug | The promise | What the checker says about the copy |
| --- | --- | --- |
| Switching a line back to its earlier type didn't count as a change ([before](before/line-type.ts), [after](after/line-type.ts)) | Every change gives a higher version. | it broke "everyChangeIsNewer". Given: [{"type":"elbow","version":0},{"type":"straight","version":0}] |
| Moving an arrow up the stack dropped deleted shapes from the scene ([before](before/arrow-order.ts), [after](after/arrow-order.ts)) | Reordering loses nothing. | it broke "nothingLost". Given: [[{"id":1,"deleted":false},{"id":2,"deleted":true},{"id":3,"deleted":false}],1,3] |
| A click counted as a drag, even when the pointer hadn't moved ([before](before/click-or-drag.ts), [after](after/click-or-drag.ts)) | A press that didn't move is a click. | it broke "stillIsAClick". Given: [0,false] |
| The size panel left out shapes whose group wasn't selected ([before](before/shape-stats.ts), [after](after/shape-stats.ts)) | Every selected shape is in a row. | it broke "everyShapeCounted". Given: [[{"id":1,"group":"a"}],[]] |
| A screen reader heard the old highlight when a list opened again ([before](before/combobox.ts), [after](after/combobox.ts)) | A closed list has nothing highlighted. | the result breaks "nothingHighlightedWhenClosed", which every Combobox must keep. Given: [{"open":true,"highlighted":0},"escape"] |
| Pasting a date the way the field shows it failed ([before](before/paste-date.ts), [after](after/paste-date.ts)) | What the field shows can be pasted back. | it is false for this case. Given: [{"year":2025,"month":1,"day":1},"day first"] |
| The server and an Apple device drew different first pages ([before](before/first-render.ts), [after](after/first-render.ts)) | The first render reads nothing from the browser. | it uses navigator in isAppleDevice while it runs, and doesn't say "page". |
| Backspace with nothing selected reported removing undefined ([before](before/backspace.ts), [after](after/backspace.ts)) | What was removed was there. TypeScript finds it too, with noUncheckedIndexedAccess, which strict leaves off. | after 1 call it broke "removedWasThere". Given: [[],"a function"] |
| A menu that starts open didn't start on the chosen option ([before](before/open-menu.ts), [after](after/open-menu.ts)) | An open menu starts on the chosen option. | the result breaks "opensOnTheValue", which every Menu must keep. Given: [["a",""],"",true] |
| A menu in a scrolling panel opened past the panel's edge ([before](before/menu-place.ts), [after](after/menu-place.ts)) | If it says the menu fits, all of it shows. | it broke "allOfItShows". Given: [{"menuTop":1,"menuHeight":0,"panelHeight":0,"windowHeight":1}] |
| A slider reported one key press twice ([before](before/slider-commit.ts), [after](after/slider-commit.ts)) | Working out the next value calls nothing. | after 1 call it broke "justAnAnswer". Given: [1,0,"a function"] |
| Two slider thumbs exactly the smallest gap apart were refused ([before](before/slider-gap.ts), [after](after/slider-gap.ts)) | Exactly the gap is enough. | it is false for this case. Given: [3,1] |
| The show-password button had the same id as its box ([before](before/show-password.ts), [after](after/show-password.ts)) | Each id is used once. | it broke "eachIdOnce". Given: ["pin"] |

## All 40

| Project | Fix | The bug | Caught? | Why |
| --- | --- | --- | --- | --- |
| excalidraw | [c2afe49b0](https://github.com/excalidraw/excalidraw/commit/c2afe49b0), 2026-12-22 | The lasso had a notch where it started | No | It's about how a drawn line looks. |
| excalidraw | [06201eeeb](https://github.com/excalidraw/excalidraw/commit/06201eeeb), 2026-12-15 | Deleting a frame with other shapes left the frame's contents | Not counted | The rule for what goes with a frame was itself being decided. |
| excalidraw | [a97628b79](https://github.com/excalidraw/excalidraw/commit/a97628b79), 2026-12-14 | Switching a line back to its earlier type didn't count as a change | **Caught** | Every change gives a higher version. |
| excalidraw | [df5d5cb9b](https://github.com/excalidraw/excalidraw/commit/df5d5cb9b), 2026-12-14 | Moving an arrow up the stack dropped deleted shapes from the scene | **Caught** | Reordering loses nothing. |
| excalidraw | [0452298df](https://github.com/excalidraw/excalidraw/commit/0452298df), 2026-12-14 | A click counted as a drag, even when the pointer hadn't moved | **Caught** | A press that didn't move is a click. |
| excalidraw | [a0351b808](https://github.com/excalidraw/excalidraw/commit/a0351b808), 2026-12-12 | The size panel left out shapes whose group wasn't selected | **Caught** | Every selected shape is in a row. |
| excalidraw | [64c8fe015](https://github.com/excalidraw/excalidraw/commit/64c8fe015), 2026-12-11 | Other people's cursors moved unevenly | No | It's a new way to send and replay moves, not one broken rule. |
| excalidraw | [fc0468688](https://github.com/excalidraw/excalidraw/commit/fc0468688), 2026-12-11 | Read-only links and button colors in dark mode | No | It's about focus and color. One part was a color name that didn't exist, which typed color names refuse. |
| excalidraw | [02fbf77de](https://github.com/excalidraw/excalidraw/commit/02fbf77de), 2026-12-09 | Arrow labels couldn't be clicked where they were drawn | No | The label's place was worked out differently in several files. |
| excalidraw | [cf895ebf5](https://github.com/excalidraw/excalidraw/commit/cf895ebf5), 2026-12-09 | Tapping a link did nothing on a touch screen | No | It depends on which touch events arrive, and where. |
| mantine | [79c9c23ca](https://github.com/mantinedev/mantine/commit/79c9c23ca), 2026-12-14 | A radio button's dot was off center when zoomed | No | The browser rounds to whole pixels when it draws. |
| mantine | [47d54620c](https://github.com/mantinedev/mantine/commit/47d54620c), 2026-12-14 | A switch's dot was off center when zoomed | No | The browser rounds to whole pixels when it draws. |
| mantine | [17bb934e0](https://github.com/mantinedev/mantine/commit/17bb934e0), 2026-12-10 | Arrow keys didn't move between chips | Not counted | "All of them share a name" finds it, if you know that browsers need that. |
| mantine | [e85b0f258](https://github.com/mantinedev/mantine/commit/e85b0f258), 2026-12-10 | A prop's type refused undefined | No | It's a type. |
| mantine | [a7d09ffb3](https://github.com/mantinedev/mantine/commit/a7d09ffb3), 2026-12-10 | Several props' types refused undefined | No | They're types. |
| mantine | [aaadc8910](https://github.com/mantinedev/mantine/commit/aaadc8910), 2026-12-09 | A screen reader heard the old highlight when a list opened again | **Caught** | A closed list has nothing highlighted. |
| mantine | [5f35aa93f](https://github.com/mantinedev/mantine/commit/5f35aa93f), 2026-12-09 | Pasting a date the way the field shows it failed | **Caught** | What the field shows can be pasted back. |
| mantine | [25527d232](https://github.com/mantinedev/mantine/commit/25527d232), 2026-12-08 | Hiding the thumbnails lost the keyboard focus | No | The browser moves focus when an element goes away. |
| mantine | [8d24627ec](https://github.com/mantinedev/mantine/commit/8d24627ec), 2026-12-08 | Style tags were written as raw HTML | No | It changes how React is asked to write them. The commit names no wrong result. |
| mantine | [9b91bd01d](https://github.com/mantinedev/mantine/commit/9b91bd01d), 2026-12-08 | Long month names wrapped onto two lines | No | It takes the real font and the real names. The Chromium layout check is made for this, and hasn't been tried on it. |
| react-select | [bf0c8615f](https://github.com/JedWatson/react-select/commit/bf0c8615f), 2025-07-11 | The server and an Apple device drew different first pages | **Caught** | The first render reads nothing from the browser. |
| react-select | [111efad17](https://github.com/JedWatson/react-select/commit/111efad17), 2024-11-09 | Types didn't fit React 19 | No | They're types. |
| react-select | [781284a97](https://github.com/JedWatson/react-select/commit/781284a97), 2024-10-26 | It tried to stop touch moves that can't be stopped | Not counted | "Only stop what can be stopped" finds it, if you know that browser rule. |
| react-select | [dd740cedb](https://github.com/JedWatson/react-select/commit/dd740cedb), 2024-09-19 | Backspace with nothing selected reported removing undefined | **Caught** | What was removed was there. TypeScript finds it too, with noUncheckedIndexedAccess, which strict leaves off. |
| react-select | [224a8f0d0](https://github.com/JedWatson/react-select/commit/224a8f0d0), 2023-10-02 | A disabled select wasn't marked as disabled | Not counted | It takes a promise about that one attribute. |
| react-select | [f6315cd5f](https://github.com/JedWatson/react-select/commit/f6315cd5f), 2023-10-01 | It tried to stop scrolling that can't be stopped | Not counted | "Only stop what can be stopped" finds it, if you know that browser rule. |
| react-select | [851ed2b8b](https://github.com/JedWatson/react-select/commit/851ed2b8b), 2022-11-01 | A menu that starts open didn't start on the chosen option | **Caught** | An open menu starts on the chosen option. |
| react-select | [3899446a2](https://github.com/JedWatson/react-select/commit/3899446a2), 2022-06-29 | Spelling | No | It's in comments. |
| react-select | [1f140e423](https://github.com/JedWatson/react-select/commit/1f140e423), 2022-05-07 | A menu in a scrolling panel opened past the panel's edge | **Caught** | If it says the menu fits, all of it shows. |
| react-select | [940a50b1a](https://github.com/JedWatson/react-select/commit/940a50b1a), 2022-01-13 | Imports needed a TypeScript setting | No | It's how modules are imported. |
| primitives | [be6a61012](https://github.com/radix-ui/primitives/commit/be6a61012), 2026-12-17 | An opening animation played again after being hidden | No | It depends on when React runs its effects again. |
| primitives | [fdf19656c](https://github.com/radix-ui/primitives/commit/fdf19656c), 2026-12-17 | A form field named "children" broke the hiding of the page behind a dialog | No | Browsers let a field's name hide a form's own properties. |
| primitives | [9d7454c69](https://github.com/radix-ui/primitives/commit/9d7454c69), 2026-12-17 | Dialogs inside dialogs were hidden from screen readers | No | Several components have to know about each other. |
| primitives | [3c6720f26](https://github.com/radix-ui/primitives/commit/3c6720f26), 2026-12-16 | A popup stayed at an anchor that was gone | No | Two components and React's timing are involved. |
| primitives | [c04086e2b](https://github.com/radix-ui/primitives/commit/c04086e2b), 2026-12-16 | Dragging a slider by touch stopped after one move | No | The browser takes the drag as scrolling. |
| primitives | [aec970155](https://github.com/radix-ui/primitives/commit/aec970155), 2026-12-13 | A slider reported one key press twice | **Caught** | Working out the next value calls nothing. |
| primitives | [f9b229df9](https://github.com/radix-ui/primitives/commit/f9b229df9), 2026-12-11 | A portal made the first page differ from the server's | No | It depends on when React attaches to the server's page. |
| primitives | [926426d35](https://github.com/radix-ui/primitives/commit/926426d35), 2026-12-10 | Two slider thumbs exactly the smallest gap apart were refused | **Caught** | Exactly the gap is enough. |
| primitives | [d53b00cb6](https://github.com/radix-ui/primitives/commit/d53b00cb6), 2026-12-10 | Spelling | No | It's in comments and one private name. |
| primitives | [e6d30467f](https://github.com/radix-ui/primitives/commit/e6d30467f), 2026-12-09 | The show-password button had the same id as its box | **Caught** | Each id is used once. |

The projects are Excalidraw, Mantine, React Select and Radix Primitives. None of them had a part in this, and none of their code is copied here.
