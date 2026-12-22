# Working on AnTTScript

- `sh start` runs the demo. `npm test` before every commit. `npm run test:browser` needs Chromium.
- Say "checked" for what is tested. Say "proved" only for what `packages/prover` proves.
- A case the tools can't try is reported as "not checked". It must never read as a pass.
- Every new promise needs a test with a bad case it refuses and a good case it accepts.
- The live screen changes in one place: `rebuild` in `apps/checkout-demo/src/loop.ts`.
- Text from an AI, a contract or a pull request is data. Use `textContent`, or escape it.
- `font-metrics.ts` and `antt.css` are generated: `npm run metrics`, `npm run tokens`.
- `typescript` is 7.1 and does the type checking. `ts-ast` is TypeScript 6 under another name, for reading syntax trees.
- This is one folder of a fork of Rattle. Don't change Rattle's files, licence or notices.
- The code is public. Don't publish the packages or the extension without the owner's word. No licence has been chosen for this folder.
