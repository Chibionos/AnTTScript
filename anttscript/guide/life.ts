// Runs the example component and its broken twin, then writes LIFE.md.
//   node guide/life.ts [--check]
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { checkLife, lifeRules } from "../packages/checker/src/life.ts";
import type { LifeRule } from "anttscript";

const root = resolve(import.meta.dirname, ".."), read = (f: string) => readFileSync(join(root, "examples/life", f), "utf8").trim(), wrong: string[] = [];
const good = await checkLife(join(root, "examples/life/src/Combobox.contract.ts")), bad = (await checkLife(join(root, "examples/life/broken/Combobox.contract.ts"))).filter(r => r.status === "broken");
for (const r of good) if (r.status !== "checked") wrong.push(`the good example: ${r.promise} is ${r.status}`);
if (bad.length !== 1) wrong.push(`the broken example should break one promise, and breaks ${bad.length}`);
const about: Record<LifeRule, [string, string]> = {
  ids: ["A label opens the wrong box, since two share an id.", "Each id is on one element."],
  references: ["A screen reader says nothing, because the description was removed.", "`aria-labelledby`, `aria-describedby`, `aria-controls`, `aria-activedescendant` and `for` name something that is there. A closed popup is allowed for `aria-controls`."],
  focus: ["After \"Delete\", the keyboard starts again at the top of the page.", "When the focused element goes away, the focus moves somewhere."],
  errors: ["The page goes blank on the third click.", "Nothing throws, and React logs no error."],
  twice: ["One click saves twice in Strict Mode.", "Strict Mode makes the same calls through the props."],
  hidden: ["A panel that was hidden plays its first animation again, or loses its text.", "React's `Activity` hides it and shows it, and the page is the same. This needs React 19.2, and older versions leave it out of the report."],
  server: ["The page flickers as it loads.", "What a server draws matches the first page in the browser."],
  leftovers: ["The page slows down each time a panel opens.", "Every listener on the page and every interval is gone once the component is."],
};
const page = [
  "<!-- Written by guide/life.ts after it ran the example. -->", "# A component over time", "",
  "Most UI bugs need an order: open, close, open again. A test tries the orders someone thought of. `life` names what a person can do, and the checker tries every order of up to three acts from each start.", "",
  "It runs in jsdom, so it needs no browser. It can't see sizes, color, scrolling or touch.", "",
  "## Example", "", "In [`Combobox.contract.ts`](examples/life/src/Combobox.contract.ts):", "", "```ts", read("src/Combobox.contract.ts"), "```", "",
  "**The bug:** Escape closes the list and keeps the highlight. The next click opens it with a row already chosen, and Enter picks it.", "",
  "What the checker says about [the broken one](examples/life/broken/Combobox.tsx):", "", "```text", `after ${bad[0]?.acts?.join(", ")}: ${bad[0]?.promise} is broken`, "```", "",
  "Every single step is right, and only that order shows it.", "",
  "## Held with nothing written", "", "| Rule | The bug when it's broken | What is looked at |", "| --- | --- | --- |",
  ...(Object.keys(lifeRules) as LifeRule[]).map(r => `| \`${r}\` | ${about[r][0]} | ${about[r][1]} |`), "",
  "When one doesn't fit a component, say why: `except: { focus: \"the page moves on to the next step\" }`. The report lists it.", "",
  "## Limits", "",
  "- Three acts deep. Every order of one and two acts is always tried. Orders of three stop at 1,000 runs from each start, and the report then says how far it got.",
  "- Time only passes when an act says `p.wait(ms)`. Network calls need a stand-in, given through props.",
  "- An act whose part isn't on the page is skipped.", "",
  "## What only a browser can check", "",
  "These run in Chromium, through the same contract:", "", "| Written as | Says |", "| --- | --- |",
  "| `browser: { draggable: [\"thumb\"] }` | A finger can drag it, and the page doesn't take the drag as scrolling |",
  "| `browser: { centered: { dot: \"ring\" }, zooms: [1, 1.25, 1.5, 2] }` | Its drawn pixels sit in the middle of the other part, at each zoom |",
  "| `layout: { …, promises: { oneLine: s => s.lines(\"title\") === 1 } }` | Its text takes that many lines at every width, in the real font |", "",
  "**These three are written and have never been run.**", "",
].join("\n");
const to = join(root, "LIFE.md");
if (!process.argv.includes("--check")) writeFileSync(to, page); else if (!existsSync(to) || readFileSync(to, "utf8") !== page) wrong.push("LIFE.md is out of date. Run: npm run guide");
for (const w of wrong) console.error(`✗ ${w}`);
if (wrong.length) process.exitCode = 1; else console.log("LIFE.md: the example passes, and its broken twin is caught");
