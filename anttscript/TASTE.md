<!-- Written by guide/taste.ts from the rules and the examples. -->
# What stands behind a promise, and taste

## Every promise says how it was verified

| From strong to weak | What it means |
| --- | --- |
| **proved for every input** | `antt-prove` showed it with a solver. `antt check` never says this |
| **checked on cases** | It held on every case that was tried. The report says how many |
| **checked by reading the code** | Every path of the code was read, and nothing was run |
| **run in a browser** | It held in the browser that the report names |
| **judged by a model** | A model saw nothing wrong. This needs a judge that was scored first |
| **approved by a person** | Someone looked, and said so |

A promise with none of these is **not verified**. That is never a pass, and a weaker one is never shown as a stronger one.

## A browser's answer, and when it lapses

Layout, styles, pictures and touch need a browser. On a machine that has Chromium:

```sh
npx antt check --record
```

That writes `antt.evidence.json`. Commit it. On a machine with no browser, `antt check` then says when each promise was last run and in which version. It goes back to not verified when any of these change:

- the component, or any file it uses
- the contract
- the tokens, a stylesheet it imports, or the limits below
- a font
- a package it uses
- the version of Chromium that your Playwright starts, or the part of AnTTScript that runs in the page

The report says which one it was. In CI a record never counts, because the check runs again there.

## Taste that can be measured

Turn these on in `antt.config.json`, under `measures`. They look at every state that a contract draws.

| Rule | Says | Setting | From |
| --- | --- | --- | --- |
| `contrast` | Words stand out from what is behind them: 4.5 to 1, or 3 to 1 for large text. | On. `false` turns it off | [WCAG 2.2, 1.4.3 Contrast (Minimum), level AA](https://www.w3.org/TR/WCAG22/#contrast-minimum) |
| `targets` | What can be pressed is at least 24 by 24 pixels, or has that much room around it. | On. `false` turns it off | [WCAG 2.2, 2.5.8 Target Size (Minimum), level AA](https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum.html) |
| `aligned` | Things under each other share an edge or a middle, or are clearly apart. An edge that misses by up to 3 pixels looks like a mistake. | `true` | Lidwell, Holden and Butler, Universal Principles of Design, Alignment. The 3 pixels are ours |
| `mainAction` | A screen has one main action. | `"[data-variant=primary]"` | [GOV.UK Design System, Button: avoid using multiple default buttons on a single page](https://design-system.service.gov.uk/components/button/) |
| `lineLength` | A line of text isn't too long to find the next one. | `80` | [WCAG 2.2, 1.4.8 Visual Presentation, level AAA, which says 80](https://www.w3.org/WAI/WCAG21/Understanding/visual-presentation.html) |
| `spacing` | Padding and gaps are steps on your scale. | `[4, 8, 12, 16, 24, 32]` | [Your own scale. Carbon's is one example](https://carbondesignsystem.com/elements/spacing/overview/) |
| `textSizes` | Text comes in the sizes on your scale. | `[14, 16, 20, 28]` | Your own scale |

When a color can't be known, as with words over a photo, the rule says so and the promise isn't verified.

**These rules were tested on made-up pages and on screens laid out without a browser. In a real browser they have never been run.**

## Taste that can't

Say it in the contract, in your own words:

```ts
taste: { calm: "Nothing shouts, and Save is still the first thing you see" },
```

It waits until a person has looked:

```sh
npx antt taste approve src/SaveBar.contract.ts calm --by Sam
npx antt taste reject src/SaveBar.contract.ts calm --by Sam --reason "Discard is louder than Save"
```

The approval lapses with the same changes as a browser's answer. A rejection breaks the check until the component changes. In a pull request, an approval that arrives with the change doesn't count. Someone else has to approve the pull request.

A name in a file is only a claim. Git says who committed it, and a review is what makes it safe. Give `antt.evidence.json`, `antt.taste` and `antt.config.json` an owner in `CODEOWNERS`.

### Examples

Keep a screen with a short reason, either way:

```sh
npx antt taste add shot.png --about calm --verdict rejected --reason "Two main buttons" --by Sam
```

They go in `antt.taste`. When a rejection turns out to be something you can measure, turn on the rule and add `"rule"` to the example.

[The examples in this repo](examples/taste/antt.taste) are made up to show the form. They are nobody's taste:

- **approved**, calm: One color, and it is on the thing most people want
- **approved**, calm: It says what will happen in plain words, and one red line is enough
- **rejected**, calm: Both buttons ask for the same attention, so neither gets it. Now also the rule `mainAction`
- **rejected**, calm: Red all over and an exclamation mark say panic, and the words would do

### A judge

**No judge comes with this, and none has been evaluated.** What is here is the place to put one, tried only with a stand-in that counts words.

A judge is a file that gets a new screen and your examples, and answers whether it doubts the screen and why:

```js
export default {
  name: "my judge",
  sendsTo: null, // or where the screens go, such as "api.example.com"
  async ask(question, examples) { return { doubtful: true, why: "…" }; },
};
```

```json
{ "judge": { "file": "judge.mjs", "missed": 0.1, "falseAlarms": 0.2 } }
```

- **It can only ask for a person.** When it doubts a screen, a person decides.
- **Its word counts for nothing until it is scored.** One example in three is held out, picked by the screen's own hash. `antt taste score` tries the judge on those, and counts what it missed and what it doubted for no reason. Made-up examples aren't used.
- **You choose how much it may get wrong**, so there is no default. At least 10 approved and 10 rejected screens have to be held out, which is about 60 examples.
- **The score lapses** when the judge or the examples change.
- **Nothing is sent anywhere by surprise.** A judge that sends screens away isn't asked until `sendsTo` in the settings names the same place.

A good score on few examples can still be luck, and it says nothing about a kind of screen you have no example of.
