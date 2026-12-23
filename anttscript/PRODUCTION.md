# Is it ready for production?

**Not yet.** The parts that need no browser are ready for a team to try. The parts that draw have never run in one.

This is the bar. It was written after most of the work, so read it as a list of what we know, not as a target we set beforehand. An item is **met** only when something was run that shows it. **Not run** means that the code is there and nobody has seen it work.

| | Item | State | What shows it |
| --- | --- | --- | --- |
| | **It works** | | |
| 1 | Types, and every test that needs no browser, pass on Linux with Node 22 | Met | `npm test` |
| 2 | The library, the checker, the screens and the prover pass under Bun 1.4 | Met, except a component over time | `npm run test:bun`. jsdom 31 doesn't start inside Bun, so `life` needs Node, and says so |
| 3 | The packed packages install and work in a new project, with npm and with Bun, on React 18 and 19 | Met | `npm run test:packages` |
| 4 | Pictures, styles, layout, touch, centering and measured taste work in Chromium | **Not run** | `sh start test` |
| | Interactive components of a Next.js app load without its build | Met, for the five apps we tried | 133 of 133 files, and 53 before. Eight were also used. [Which, and the limits](EVIDENCE.md#nextjs-apps) |
| 5 | It works on macOS and Windows | **Not run** | |
| 6 | The Chrome extension works on GitHub's live pages | **Not run** | Tested on copies written by hand |
| 7 | The GitHub workflows run | **Not run** | They have to be copied into `.github/workflows` first |
| | **It's worth adding** | | |
| 8 | Promises find real bugs that TypeScript, ESLint and the project's tests let through | Met, in small copies | 9 of 40 new bugs, and 13 of the first 40. [More](EVIDENCE.md) |
| 9 | The rules with nothing to write find such bugs in code they weren't tuned on | **Not met** | 0 of 40 |
| 10 | Most of what the rules report in a new project is worth fixing | **Not met** | 19 of 61 were right, and 16 wrong. The rest were true and harmless |
| 11 | The skill makes coding agents write better UI | **Not met** | No difference in three tasks, and it took longer |
| 12 | A team has used it for a month and kept it | **Not run** | |
| | **It's safe to add** | | |
| 13 | One command sets it up, and changes no component | Met | `antt init`, tried on Outline, Documenso and shadcn/ui |
| 14 | The first run doesn't fail a project for what was already there | Met | The baseline |
| 15 | Nothing is added to what people download | Met | The same bytes with and without promises |
| 16 | A build doesn't get more than 10 seconds slower for 2,000 files | Met | 6 seconds at most for 2,102 files. The 10 is ours |
| 17 | A case that couldn't be tried is never shown as a pass | Met, except in a browser | Tests for each kind. This page said "met" once before, and that was wrong: a promise about a popup that never opened was shown as kept. [What changed](EVIDENCE.md#a-promise-that-was-never-tried). Rules in `layout` don't say yet when their case never came up |
| 18 | What it runs, writes and sends is written down | Met | [SECURITY.md](SECURITY.md) |
| 19 | Someone other than its makers has looked for security problems | **Not run** | |
| | **It can be kept** | | |
| 20 | What stays the same between versions is written down | Met | [API.md](API.md), and a test that it lists every function |
| 21 | Every change that a user sees is in a changelog | Met, from 0.1.0 | [CHANGELOG.md](CHANGELOG.md) |
| 22 | It can be installed from npm | **Not met** | Not published, on purpose |
| 23 | A judge of taste has been scored on a person's choices | **Not run** | None is included. [More](TASTE.md) |

## What earns its place, and what doesn't yet

- **Promises about functions, data and components over time** do. They found bugs that nothing else in the projects had.
- **The build and editor plugins** do, for a team that writes promises.
- **The rules** are useful once, as a list to read through when you add it. They found real problems in every project. As a net for the next bug they haven't shown anything, so don't make them block a merge at first. `antt()` takes `warnOnly`, or `rules: false`.
- **The skill** hasn't shown a gain. It's there so that an agent doesn't work against the promises. Leave it out with `antt init --no-skill`.
- **Taste, pictures and touch** can't be judged until they have run.

## What would change this page

[PLAN.md](PLAN.md) has the order, with the pull request comment and the editor extension.

1. `sh start test` on a machine with Chromium. That settles number 4, one way or the other.
2. A copy of the workflows in place, and one pull request through them. That settles 6 and 7.
3. One team, one month, with the findings it ignored counted.
