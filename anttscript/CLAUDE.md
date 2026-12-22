# Working on AnTTScript

- `sh start` runs the demo. `npm test` before every commit. `npm run test:browser` needs Chromium.
- Say "checked" for what is tested. Say "proved" only for what `packages/prover` proves.
- A case the tools can't try is reported as "not checked". It must never read as a pass.
- Every new promise needs a test with a bad case it refuses and a good case it accepts.
- `GUIDE.md` and the README's construct table come from `npm run guide`, and `examples/real-bugs/README.md` from `npm run bugs`. Edit the `.ts` beside them.
- The prover and the checker have to agree. A new piece of TypeScript in the prover needs a case in `packages/prover/test/javascript.ts`.
- The live screen changes in one place: `rebuild` in `apps/checkout-demo/src/loop.ts`.
- A built-in rule needs both examples in `examples/rules`, and a test for each kind of correct code it must stay quiet about. Then `npm run guide`.
- `antt quick`, the Vite plugin and the ESLint plugin hold only checks that take about a second. Slower ones go in `antt check`.
- Text from an AI, a contract or a pull request is data. Use `textContent`, or escape it.
- `font-metrics.ts` and `antt.css` are generated: `npm run metrics`, `npm run tokens`.
- `typescript` is 7.1 and does the type checking. `ts-ast` is TypeScript 6 under another name, for reading syntax trees.
- This is one folder of a fork of Rattle. Don't change Rattle's files, licence or notices.
- The code is public. Don't publish the packages or the extension without the owner's word. This folder has its own LICENSE and NOTICE, Apache 2.0 like Rattle's.
