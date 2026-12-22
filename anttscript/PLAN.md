# What comes next

In this order. [PRODUCTION.md](PRODUCTION.md) says what is met today.

1. **Run what has never run in a browser**: `sh start test` on a machine with Chromium. Nothing that draws can be trusted before that.
2. **One table in the pull request comment**, with a line for each promise.
3. **The editor extension**, with a badge beside each promise. It isn't built yet.
4. **One team, one month**, counting the findings they ignored.

## The same words everywhere

The comment, the extension and `antt check` say the same thing about a promise. The color is a hint, and the word is the answer.

| Badge | Word | When |
| --- | --- | --- |
| Green, filled | **proved** | `antt-prove` showed it for every input. Nothing else is ever filled green |
| Green, outline only | **checked, 40 cases**, or **read in the code**, or **ran in Chromium 149, Dec 22** | It held in what was tried |
| No color | **approved by Sam, Dec 22**, or **judged by a model** | Someone's opinion, or a model's. It isn't evidence that code is right, so it is never green |
| Amber | **needs a look** | A changed picture, a question of taste, or a screen the judge doubts |
| Grey | **not verified**, with the reason | Nothing has run it, or something it rests on changed since |
| The editor's own red error | **broken**, with the input that breaks it | As the ESLint plugin shows it today |

Someone who can't tell the colors apart loses nothing, because each badge has its word.

## The pull request comment, as built and as planned

Today the workflow posts one comment and updates it in place, with nothing to install. [`comment`](packages/checker/src/report.ts) writes it.

| Planned | Today |
| --- | --- |
| A table with a line for each promise | Broken and unverified promises are listed. Promises about functions and data that held are only counted. Then comes one line that counts each way of verifying |
| It says "proved" where that is true | It can't. `antt-prove` runs apart, and its result isn't in the report |
| The screen beside each question of taste | Changed pictures are shown in their own table. A question of taste, or a screen the judge doubts, is only named |
| Measured limits fail the check | Built, and never run in a browser |
| A flagged screen waits for a person's approval | Built and tested on made-up runs |
| While building, taste only warns | Nothing says anything about taste while building. It needs a browser, so only `antt check` does it |
| It runs on GitHub | Never yet. The workflows have to be copied into place first |

## The editor extension

**VS Code first**, because Cursor and most other editors built on it take the same extension. JetBrains would be a second one, if people ask. Until then the ESLint plugin works there, for what is broken.

**What it shows.** The badge sits at the end of the line where the promise is written. Hovering over it says how it was verified, on how many cases, when, and what made it lapse.

**What it reuses.** It checks nothing itself, so it can't disagree with the comment:

- `.antt/report/report.json`, which already lists every promise with its file, line, state and how it was verified
- `.antt/quick.json`, from the build and `antt quick`, which already remembers what each file said
- `antt.evidence.json`, for the last browser run and people's approvals

**What is missing for that:** the report doesn't remember what each file said when it was written, and it has no proofs in it. Both come with step 2.

**When you type**, the badges of that file turn grey and say "edited since", until the next check. An old green on new code would be the worst mistake it could make.

**What it won't do.** It won't run a project's code when a folder is opened. A button runs `antt quick`, and only in a workspace you trust. It won't approve anything by itself. Text from the code is shown as text, never as links or commands.

**How it's checked, before anyone relies on it:**

- A test for each way of verifying: only "proved" gets the filled green, and judged and approved never get a green one.
- A bad case for each badge: an edited file, a lapsed run, a missing report and a report from another commit all turn grey.
- The same report given to the comment and to the extension names the same state for every promise.
- It runs in a real VS Code, which the tests here can't start. Until then it reads "not run" in PRODUCTION.md.

It goes in no store until the owner says so.
