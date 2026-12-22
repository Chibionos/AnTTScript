// Writes TASTE.md from the rules, and checks that the made-up examples can be read.
//   node guide/taste.ts [--check]
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { howSaid, measures, readExamples } from "../packages/checker/src/index.ts";
import type { MeasureId } from "../packages/checker/src/index.ts";

const root = resolve(import.meta.dirname, ".."), wrong: string[] = [], at = join(root, "examples/taste"), examples = readExamples(at);
if (examples.some(e => e.by !== null)) wrong.push("an example in the public repo has to be made up, with by: null");
const setting: Record<MeasureId, string> = { contrast: "On. `false` turns it off", targets: "On. `false` turns it off", aligned: "`true`", mainAction: "`\"[data-variant=primary]\"`", lineLength: "`80`", spacing: "`[4, 8, 12, 16, 24, 32]`", textSizes: "`[14, 16, 20, 28]`" };
const from = (s: string) => s.replace(/^(.*?): (https:\S+)$/, "[$1]($2)");
const page = [
  "<!-- Written by guide/taste.ts from the rules and the examples. -->", "# What stands behind a promise, and taste", "",
  "## Every promise says how it was verified", "",
  "| From strong to weak | What it means |", "| --- | --- |",
  `| **${howSaid.proved}** | \`antt-prove\` showed it with a solver. \`antt check\` never says this |`,
  `| **${howSaid.checked}** | It held on every case that was tried. The report says how many |`,
  `| **${howSaid.read}** | Every path of the code was read, and nothing was run |`,
  `| **${howSaid.browser}** | It held in the browser that the report names |`,
  `| **${howSaid.judged}** | A model saw nothing wrong. This needs a judge that was scored first |`,
  `| **${howSaid.approved}** | Someone looked, and said so |`, "",
  "A promise with none of these is **not verified**. That is never a pass, and a weaker one is never shown as a stronger one.", "",
  "## A browser's answer, and when it lapses", "",
  "Layout, styles, pictures and touch need a browser. On a machine that has Chromium:", "", "```sh", "npx antt check --record", "```", "",
  "That writes `antt.evidence.json`. Commit it. On a machine with no browser, `antt check` then says when each promise was last run and in which version. It goes back to not verified when any of these change:", "",
  "- the component, or any file it uses", "- the contract", "- the tokens, a stylesheet it imports, or the limits below", "- a font", "- a package it uses", "- the version of Chromium that your Playwright starts, or the part of AnTTScript that runs in the page", "",
  "The report says which one it was. In CI a record never counts, because the check runs again there.", "",
  "## Taste that can be measured", "", "Turn these on in `antt.config.json`, under `measures`. They look at every state that a contract draws.", "",
  "| Rule | Says | Setting | From |", "| --- | --- | --- | --- |",
  ...measures.map(m => `| \`${m.id}\` | ${m.says} | ${setting[m.id]} | ${from(m.from)} |`), "",
  "When a color can't be known, as with words over a photo, the rule says so and the promise isn't verified.", "",
  "**These rules were tested on made-up pages and on screens laid out without a browser. In a real browser they have never been run.**", "",
  "## Taste that can't", "",
  "Say it in the contract, in your own words:", "", "```ts", "taste: { calm: \"Nothing shouts, and Save is still the first thing you see\" },", "```", "",
  "It waits until a person has looked:", "", "```sh", "npx antt taste approve src/SaveBar.contract.ts calm --by Sam", "npx antt taste reject src/SaveBar.contract.ts calm --by Sam --reason \"Discard is louder than Save\"", "```", "",
  "The approval lapses with the same changes as a browser's answer. A rejection breaks the check until the component changes. In a pull request, an approval that arrives with the change doesn't count. Someone else has to approve the pull request.", "",
  "A name in a file is only a claim. Git says who committed it, and a review is what makes it safe. Give `antt.evidence.json`, `antt.taste` and `antt.config.json` an owner in `CODEOWNERS`.", "",
  "### Examples", "", "Keep a screen with a short reason, either way:", "", "```sh", "npx antt taste add shot.png --about calm --verdict rejected --reason \"Two main buttons\" --by Sam", "```", "",
  "They go in `antt.taste`. When a rejection turns out to be something you can measure, turn on the rule and add `\"rule\"` to the example.", "",
  "[The examples in this repo](examples/taste/antt.taste) are made up to show the form. They are nobody's taste:", "",
  ...examples.map(e => `- **${e.verdict}**, ${e.about}: ${e.reason}${e.rule ? `. Now also the rule \`${e.rule}\`` : ""}`), "",
  "### A judge", "",
  "**No judge comes with this, and none has been evaluated.** What is here is the place to put one, tried only with a stand-in that counts words.", "",
  "A judge is a file that gets a new screen and your examples, and answers whether it doubts the screen and why:", "",
  "```js", "export default {", "  name: \"my judge\",", "  sendsTo: null, // or where the screens go, such as \"api.example.com\"", "  async ask(question, examples) { return { doubtful: true, why: \"…\" }; },", "};", "```", "",
  "```json", "{ \"judge\": { \"file\": \"judge.mjs\", \"missed\": 0.1, \"falseAlarms\": 0.2 } }", "```", "",
  "- **It can only ask for a person.** When it doubts a screen, a person decides.",
  "- **Its word counts for nothing until it is scored.** One example in three is held out, picked by the screen's own hash. `antt taste score` tries the judge on those, and counts what it missed and what it doubted for no reason. Made-up examples aren't used.",
  "- **You choose how much it may get wrong**, so there is no default. At least 10 approved and 10 rejected screens have to be held out, which is about 60 examples.",
  "- **The score lapses** when the judge or the examples change.",
  "- **Nothing is sent anywhere by surprise.** A judge that sends screens away isn't asked until `sendsTo` in the settings names the same place.", "",
  "A good score on few examples can still be luck, and it says nothing about a kind of screen you have no example of.", "",
].join("\n");
const to = join(root, "TASTE.md");
if (!process.argv.includes("--check")) writeFileSync(to, page); else if (!existsSync(to) || readFileSync(to, "utf8") !== page) wrong.push("TASTE.md is out of date. Run: npm run guide");
for (const w of wrong) console.error(`✗ ${w}`);
if (wrong.length) process.exitCode = 1; else console.log(`TASTE.md: ${measures.length} measured rules, ${examples.length} made-up examples`);
