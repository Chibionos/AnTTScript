# Promises for UI libraries you already use

You copied a component, or installed one. Someone changed it, or updated a package under it. Does Escape still close it? Does the keyboard still get back to where it was?

A pack answers that with nothing to write. It holds a library's components to what they should always do, tries every short order of use, and changes none of your code.

| Pack | For | State |
| --- | --- | --- |
| [shadcn/ui](shadcn/README.md) | Your own copies, on Radix or on Base UI | Works, not ready for production |
| [Radix, Base UI and Headless UI](libraries/README.md) | The libraries themselves, before and after an update | Works, but [catches little](libraries/SCORE.md) that their own tests don't |

> [!NOTE]
> An independent project. It isn't made or endorsed by shadcn, Radix, Base UI or Anthropic. It stands on [AnTTScript](../anttscript/README.md), and has the same [Apache 2.0 licence](../LICENSE).

## What a pack adds to tests you could write yourself

Ordinary tests with the same cases would catch most of what a pack finds. What you get is that nobody has to write them, that cases nobody wrote down are tried too, and that every order of up to two acts is tried, with as many orders of three as fit.

## Working on a pack

```sh
cd packs && npm ci && (cd test/project && npm ci)
npm test
```

- `shadcn/promises.jsx` has the promises. Each says what it's about (`when`) and what has to be true (`holds`). One that never met its case is reported as not checked, never as kept.
- A popup that never opened counts as not checked too.
- `shadcn/antt.mjs` is built from `shadcn/run.mjs`. After a change, run `npm run build`.
- `aria/promises.mjs` has the promises that any library can share, and `libraries/` says how Radix, Base UI and Headless UI draw each part.
- `shadcn/copies.json` holds what every past version of shadcn's components did, as hashes. `node shadcn/build-copies.mjs <a full clone of shadcn-ui/ui>` writes it again.
- A promise whose failure would point at a bug that nobody has reported to a library stays out until it's reported.
