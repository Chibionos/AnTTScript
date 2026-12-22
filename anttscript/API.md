# What stays the same, and what may change

This is version 0.1. It follows [semantic versioning](https://semver.org), so until 1.0 a minor version may break something. When it does, [CHANGELOG.md](CHANGELOG.md) says what to change.

## Settled

These won't change without a new minor version and a line in the changelog.

**From `anttscript`:** `requires`, `ensures`, `keeps`, `law`, `calls`, `canceled`, `order`, `equality`, `guard`, `total`, `throwsOnlyIf`, `decreases`, `claim`, `exact`, `effects`, `assume`, `todo`, `policy`, `ghost`, `reveal`, `once`, `atMostOnce`, `take`, `lend` and `contract`, with the types they take.

**From `anttscript-checker`:**

- the commands `antt init`, `check`, `quick`, `rules`, `look` and `strip`, and their options
- the way they end: 0 for kept, 1 for broken, 2 for not checked, 3 for a picture that waits for a person
- `antt()` from `anttscript-checker/vite`, and the plugin from `anttscript-checker/eslint`
- `antt.config.json` and `antt.baseline.json`
- `antt rules --json`, which says `"version": 1`
- the names of the built-in rules

## Not settled

- **What a rule finds.** Any version may find more or less. The baseline is there for that. A new rule comes only with a minor version.
- **`contract` with `browser`**, and `Screen.lines`. They have never run.
- The functions that `anttscript-checker` exports for its own packages, `report.json`, and the words in the output.
- `anttscript-screen`, `anttscript-prover` and the Chrome extension.

## Where it works

| | Versions | How we know |
| --- | --- | --- |
| Node | 22.18 or newer | Tests, on 22 |
| Bun | 1.4 | Tests |
| React | 18 and 19 | `life`, with 18 and 19. "Hidden and shown again" needs 19.2 |
| jsdom | 26, 29 and 31 | `life` |
| TypeScript in your project | Any. The checker brings its own | The types were tried with 7 |
| Vite | 8 | Tests. 6 and 7 have the same plugin form, and weren't tried |
| ESLint | 10 | Tests. 9 has the same plugin form, and wasn't tried |
| Systems | Linux | Not tried on macOS or Windows |
