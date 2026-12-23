# What stays the same, and what may change

This is version 0.1. It follows [semantic versioning](https://semver.org), so until 1.0 a minor version may break something. When it does, [CHANGELOG.md](CHANGELOG.md) says what to change.

## Settled

These won't change without a new minor version and a line in the changelog.

**From `anttscript`:** `requires`, `ensures`, `keeps`, `law`, `calls`, `canceled`, `order`, `equality`, `guard`, `total`, `throwsOnlyIf`, `decreases`, `claim`, `exact`, `effects`, `assume`, `todo`, `policy`, `ghost`, `reveal`, `once`, `atMostOnce`, `take`, `lend` and `contract`, with the types they take.

**From `anttscript-checker`:**

- the commands `antt init`, `check`, `quick`, `rules`, `taste`, `look` and `strip`, and their options
- the way they end: 0 for kept, 1 for broken, 2 for not checked, 3 for a picture that waits for a person
- `antt()` from `anttscript-checker/vite`, and the plugin from `anttscript-checker/eslint`
- `antt.config.json` and `antt.baseline.json`
- `antt rules --json`, which says `"version": 1`
- the names of the built-in rules

## Not settled

- **What a rule finds.** Any version may find more or less. The baseline is there for that. A new rule comes only with a minor version.
- **`contract` with `browser`**, `measures`, and `Screen.lines`. They have never run in a browser.
- **The `Judge` interface**, `antt.evidence.json` and `antt.taste`. Nobody has used them with a real model or a real team yet.
- The functions that `anttscript-checker` exports for its own packages, `report.json`, and the words in the output.
- `anttscript-screen`, `anttscript-prover` and the Chrome extension.

## Where it works

| | Versions | How we know |
| --- | --- | --- |
| Node | 22.18 or newer | Tests, on 22 |
| Bun | 1.4 | Tests. `life` needs jsdom, and jsdom 31 doesn't start inside Bun 1.4, so it runs in Node there. `bunx antt` does that by itself when Node is installed. Without Node, `life` is reported as not checked |
| React | 18 and 19 | `life`, with 18 and 19. "Hidden and shown again" needs 19.2 |
| jsdom | 26, 29 and 31 | `life` |
| TypeScript in your project | Any. The checker brings its own | The types were tried with 7 |
| Next.js | 13 to 16, client components | `life`, with stand-ins. 133 files from five apps load. [The limits](LIFE.md#nextjs) |
| Vite | 6, 7 and 8 | Tests on 8. On 6.4 and 7.3, a bad and a good build tried by hand |
| ESLint | 9 and 10 | Tests on 10. On 9.39, one file tried by hand |
| Systems | Linux | Not tried on macOS or Windows |
