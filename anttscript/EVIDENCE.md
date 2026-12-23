# What AnTTScript finds, and how often it is wrong

In short:

- **Promises find 9 of 40 new bugs**, from projects we hadn't used, in small copies. On the 40 bugs we started with it was 13.
- **The rules nobody has to write found none of those 40** in the projects' own code. On the first 40, which we had tuned them on, they found 7. ESLint's recommended rules found none in either set.
- **Of 61 findings in four new projects, 19 were right, 26 were true but harmless, and 16 were wrong.** We then fixed what caused most of the wrong ones, which leaves 5.
- **The skill for coding agents made no difference** in three tasks. Agents did as well without it, and were faster.

So the rules are worth having for the likely bugs they point at in code that is there today, and not as a net for the next bug. Promises are what catch those, and someone has to write them.

This page was written in two steps. [The rules for the new set](#the-rule-for-the-new-set) were committed first, in `aa26d3448`, before anyone looked at the new bugs. The scores below are for the checker as it was in that commit.

## The rule for the new set

**Projects.** Four that this work hadn't used: [ant-design](https://github.com/ant-design/ant-design), [material-ui](https://github.com/mui/material-ui), [react-spectrum](https://github.com/adobe/react-spectrum) and [tldraw](https://github.com/tldraw/tldraw).

**Bugs.** In each, the ten newest commits on the main branch, on December 22, 2026, whose first line has "fix", "fixes" or "fixed" and which change a component's code or styles under `packages/`, `src/` or `components/`. Tests, stories, docs, demos, build files, type-only files and translations don't count. Merge commits are left out. Every one of the 40 is counted, spelling fixes and all.

**Caught with nothing written.** `antt rules` runs on the project's own files as they were just before the fix. It counts only when a finding is about that bug, and the fix makes it go away.

**Caught by a promise.** Someone writes a small copy with the same mistake. It counts when the checker breaks a promise on the copy and keeps it once fixed, and when the promise says what the code is for. A promise that you would write only after meeting the bug doesn't count.

**False alarms.** `antt rules` runs on each project as it is on that day. All findings are read by hand, or an evenly spaced 50 when there are more. A finding is **right** when the code can do what the finding says, **harmless** when it can and nobody would notice, and **wrong** when it can't.

**Next to other tools.** ESLint runs on the same files before and after each fix, with the recommended rules of `eslint-plugin-react-hooks`, `eslint-plugin-react` and `eslint-plugin-jsx-a11y`.

## The new 40

| | Found |
| --- | --- |
| By `antt rules`, in the project's own code, with nothing written | 0 of 40 |
| By a promise about what the code is for, in a small copy | 9 of 40 |
| By ESLint's recommended rules, in the project's own code | 0 of 40 |

[Each bug, and why it was or wasn't caught](examples/fresh-bugs/README.md). Three of the nine are held for every component by [`life`](LIFE.md), and two of those need nothing written but the props to start with and what a person can do.

Three more had a promise that fits, and the checker never tried the value that breaks it: text with `$&` in it, an emoji, and a tenth. It tries those now. They don't count.

TypeScript and each project's own tests ran before these bugs shipped. So they found none of the 40, by how the set was picked. That says nothing about the bugs they stopped earlier.

## The first 40

The original score stands: [promises catch 13 of 40](examples/real-bugs/README.md) in small copies. Everything since then was made with those bugs in view, so this is not a fair test of it:

| | Found |
| --- | --- |
| By `antt rules`, in the project's own code | 7 of 40, of which 4 are not among the 13 |
| By a promise or a rule | 17 of 40 |
| By ESLint's recommended rules | 0 of 40 |

## False alarms

`antt rules` on whole projects, as they were on December 22, 2026. One person's reading, so another might move a few between "right" and "harmless".

| Project | Files | Findings | Right | Harmless | Wrong | After the fixes |
| --- | --- | --- | --- | --- | --- | --- |
| ant-design | 2,209 | 1 | 1 | 0 | 0 | 1 |
| material-ui | 27,675 | 14 | 2 | 8 | 4 | 14 |
| react-spectrum | 3,301 | 17 | 4 | 8 | 5 | 13 |
| tldraw | 2,692 | 29 | 12 | 10 | 7 | 22 |
| **All** | 35,877 | **61** | **19** | **26** | **16** | **50**, 5 of them wrong |

- **Right** was, for instance: a chat box that sends a half-written Japanese message on Enter, a CSS variable that nothing sets, and a key listener that is never removed.
- **Harmless** was: a size of 0 that falls back to 16, or an email box where nobody composes words.
- **Wrong** was mostly `drag-by-touch`, which didn't look at stylesheets. It does now. The rest needed knowledge of the running page.

The last column was measured on the same projects that showed us the mistakes. A new project may do worse.

While making the rules we also tuned them on Outline, Documenso and shadcn/ui. They gave 111 findings at first and 26 after that.

## Time

On a machine with 4 cores:

| | |
| --- | --- |
| `antt init`, from the command to the first findings | 7 to 18 seconds, for 2,100 to 4,500 files |
| `antt rules` | 5 to 12 seconds for about 2,000 files |
| `antt rules` on material-ui, 27,675 files, most of them icons | 27 seconds |
| Added to a Vite build of Outline, 2,102 files | 5.7 to 6 seconds at most. The bundle was built without its packages, so a real build is longer and hides more of this |
| Added to what the browser downloads | Nothing. The built files are the same to the byte |
| One component with `life`, 5 acts and 2 starts | about 3 seconds |
| One with a popup from Radix or Base UI | 6 to 8 seconds with 5 acts and 1 start. About a minute with 7 acts and 5 starts |
| Memory | up to about 800 MB for `antt check` with `life` |

## A promise that was never tried

On December 22, 2026, a trial on real components showed that `life` said "kept" about dialogs, menus and lists that had never opened. Two faults stood behind it:

- Radix and Base UI look for a page once, as they load, and the checker loaded them before there was one. So their popups drew nothing.
- A rule like "when it's open, the focus is inside" holds for something that never opens, and nothing said so.

Both are fixed. Packages now load with a page there, and a rule whose case never came up is **not checked**, for functions, types, laws, claims and components. Then we ran again what this page and the examples rest on:

| | Before | Now |
| --- | --- | --- |
| New bugs that promises catch | 9 of 40 | 9 of 40 |
| First bugs that promises catch | 13 of 40 | 13 of 40 |
| Constructs whose example passes, with a broken twin that is caught | 42 | 42 |
| Examples with a part that never ran | 2, shown as kept | 0 |

The two were `date-cycle`, one of the nine, and `sort-menu`, a construct. `date-cycle` had half a rule that its own data never reached. The rule is now stricter and still catches the bug. For `sort-menu` the checker never tried the word that the code looks for, and now it does. The scores for `antt rules` don't change, because it only reads code.

The three bugs of the nine that `life` holds are in components with a made-up popup inside, so the first fault didn't touch them.

Older reports of your own may be too kind. Run `antt check` again on any contract about a popup.

## Next.js apps

A file "loads" when the checker can run it with its packages. We took every file that starts with `"use client"` in five open source apps, as they were on December 22, 2026:

| App | Files | Loaded before | Load now |
| --- | --- | --- | --- |
| [taxonomy](https://github.com/shadcn-ui/taxonomy) | 42 | 4 | 42 |
| [chatbot](https://github.com/vercel/chatbot) | 57 | 39 | 57 |
| [commerce](https://github.com/vercel/commerce) | 15 | 3 | 15 |
| [saas-starter](https://github.com/nextjs/saas-starter) | 12 | 6 | 12 |
| [next-learn](https://github.com/vercel/next-learn), the finished dashboard | 7 | 1 | 7 |
| **All** | **133** | **53** | **133** |

Node can't find `next/link` and the like by itself, and that stopped most of them. These five are what the fix was made with, so a new app may do worse. taxonomy needed one public setting in its `.env` first.

Loading isn't using. We wrote contracts for eight components from four of the apps: a search box, page links, a mobile menu, a picture gallery, a theme menu, two sign-in forms and a main menu. All eight ran, and using them showed one more false alarm, about the focus after Headless UI closes a menu. It is fixed. For the three from taxonomy, the first page from a server couldn't be compared, because that copy needs the app's secret settings.

What stays out: a server action never answers here, `async` Server Components don't run, and no part of Next.js itself is tested.

## The skill

Three tasks on small components: a tag input, a search box and a table. Each was done once by an agent with the skill and AnTTScript, and once by the same kind of agent without them. The 54 hidden tests were written first.

| | With | Without |
| --- | --- | --- |
| Hidden tests passed | 54 of 54 | 54 of 54 |
| Minutes, for each task | 22, 16 and 9 | 3, 2 and 2 |
| Left behind | Contracts and tests | Tests |

Both sides did everything right, so these tasks were too easy to tell them apart. What the skill cost is clear, and what it gives isn't shown. All three agents said that the checker found real bugs in the code they started from, and none in their own. They also reported gaps in the checker and the skill, and most of those are fixed now.

## What this doesn't show

- Whether people write good promises in time. Each promise here was written by someone who had read the fix.
- Anything about pictures, styles, layout or touch in a real browser. Those tests are written and have never run.
- How it does over months in a team.
