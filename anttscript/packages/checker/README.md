# anttscript-checker

Checks the promises written with `anttscript`. Install it for development only.

```sh
npx antt check src          # every promise in a folder
npx antt strip src/file.ts  # the file with its promises removed
```

Functions and data are tried on small inputs made from their types. Layout, styles and pictures need a browser: install `playwright` and run `npx playwright install chromium`. Without one, those checks are reported as not run, which is never a pass.

**Checked** means tested. It isn't a proof.

This is an independent project. It isn't made or endorsed by Anthropic. It is licensed under the Apache License 2.0.
