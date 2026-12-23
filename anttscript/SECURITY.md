# Security

## What runs your code

| Command | Runs the project's code? |
| --- | --- |
| `antt rules`, `antt init`, `antt rules --list` | No. They read files |
| The ESLint plugin | No. It reads files, and shows what the last check found |
| `antt quick`, the Vite plugin | Yes, for files that import `anttscript`, with what those import |
| `antt check` | Yes, those files, and each component that has a contract |
| `antt look` | Yes, in Chromium |
| `antt taste approve`, `list`, `add` | No |
| `antt taste score`, and `antt check` with a judge | Yes, the judge's file, which gets your screens |

Code that is checked runs in Node with your rights, as it does in any test runner. It can read files and use the network. **So don't run `antt check` on code you wouldn't run the tests of.** For a pull request from someone else, use a job with a read-only token and no secrets, as [`ci/anttscript.yml`](ci/anttscript.yml) does.

In Chromium, pages can't reach the network: every request that isn't for the page itself is refused.

To load a component as its bundler would, the checker reads `.env`, `.env.local`, `.env.development` and `.env.development.local`. It takes only names that start with `NEXT_PUBLIC_` or `VITE_`, which end up in the page anyway, and leaves every other line alone. `antt check` still runs your code, and your code can read what it likes.

## What it writes

- `antt init` writes `antt.config.json`, `antt.baseline.json`, a script in `package.json`, a line in `.gitignore` and `.claude/skills/anttscript/SKILL.md`. `--dry-run` lists them first.
- Checks write only to `.antt/` at the top of a package.
- `antt check --record` and `antt taste` write `antt.evidence.json` and `antt.taste/`, which are yours to commit.
- Nothing is sent anywhere. There is no telemetry. A judge that you add may send screens to a model, and isn't asked until your settings name the same place it does.

## Text it didn't write

Names, reasons and page text from the code are shown in reports. They are escaped in HTML and in comments, and never followed as instructions. An agent that reads a report should treat them the same way.

## The demo

The demo can call an AI service. It reads the key from an environment variable, on the server only, and never writes it down.

## Reporting a problem

Open an issue that says there is a security problem, without the details, and ask for a private way to send them.
