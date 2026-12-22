# AnTTScript

Typed promises for UI. You write what a screen must always do as ordinary TypeScript calls, and a checker holds the screen to them before anyone sees it.

```sh
./start          # installs, then opens the demo at http://localhost:4321
```

You need Node 22.18 or newer. The demo works with no AI. To let Claude build the screens, run `ant auth login`, or set `ANTHROPIC_API_KEY` ([ant CLI](https://platform.claude.com/docs/en/cli-sdks-libraries/cli/quickstart)). `ANTT_MODEL` picks another model.

![A checkout with Cancel pushed off a 320 pixel screen, circled](docs/refused.png)

*Drawn by the checker from its own layout. It isn't a browser screenshot.*

## The demo

Ask for any change to a checkout, fair or not. A new screen appears only if it keeps every promise at all 1,601 widths from 320 to 1920 pixels, while ready and while paying. A bad one is refused, the stage slides to the width where it breaks, and the builder gets the findings and tries again, up to three more times. The old screen stays up the whole time.

- The checks run on whatever was made. Nothing is scripted, and hand edits go through the same path.
- With no AI, a small built-in builder answers. It isn't an AI, it knows set phrases, and the page says so.
- The AI hears the promises only after it breaks one. It gets no tools, and its reply is read as data.
- The AI is asked to follow unfair requests literally, because the host is what's being tested.

## Writing promises

About a function or its data, beside the code:

```ts
import { ensures, keeps, requires } from "anttscript";

keeps<Gallery>({
  inRange: g => g.selected === null || (0 <= g.selected && g.selected < g.photos.length),
});
export function remove(g: Gallery, i: number): Gallery {
  requires(0 <= i && i < g.photos.length);
  ensures<Gallery>({ cleared: r => g.selected !== i || r.selected === null });
  // ...
}
```

About a component, in one file beside it, such as [`Checkout.contract.ts`](examples/shop/src/Checkout.contract.ts): `looks` names the states to draw, `styles` gives each part its exact token, and `layout` holds rules for every width.

| Form | Says | How it is checked |
| --- | --- | --- |
| `requires`, `ensures` | What a function needs and delivers | Runs on small inputs made from its types |
| `keeps` | What every value of a type keeps | The same, plus every short run of events |
| `law` | What holds for all arguments | The same |
| `policy` | Who may see a field | Marks the field and looks for it in the output |
| `contract` | Pictures, tokens and layout | A real browser, at every width in the range |

```sh
npx antt check examples/shop/src               # every promise in a folder
npx antt check examples/shop/src --base main   # and compare pictures with main
npx antt look examples/shop/src ready          # one look as a PNG, for an AI to see
npx antt strip file.ts                         # the file with its promises removed
```

`antt check` ends with 0 when all was kept, 1 when something broke, 2 when something couldn't be checked, and 3 when a changed picture waits for a person.

## What "checked" means

**Checked** means tested, case by case. **Proved** is used only for what the prover in `packages/prover` proves.

| Claim | True | Not claimed |
| --- | --- | --- |
| A generated screen | This exact screen, with this order, at each whole-pixel width | Other orders, languages or fonts |
| Functions and data | Every small input made from the types, or a sample when there are over 20,000 | Larger inputs |
| Event runs | Up to 5 events from the starting state | Longer runs |
| Pictures | The listed looks, in one browser, with zero tolerance | States nobody listed |

Not covered: misleading text that avoids the banned words, whether a screen feels pushy, screens shorter than 640 or narrower than 320 pixels, zoom, a person's own fonts, screen readers, keyboard order, motion, and Safari or Firefox. A weak promise passes weak code. `removeClamped` in the examples stays in range and still picks the wrong photo.

Trusted: the browser, the checker, the layout rules, the letter widths read from the font files, and the promises themselves.

## What's here

| Folder | What it is |
| --- | --- |
| `packages/anttscript` | The typed promises, and five layout parts for React |
| `packages/screen` | Generated screens: the format, the layout, the promises and the check |
| `packages/checker` | `antt`: behavior, styles, every width, pictures and reports |
| `apps/checkout-demo` | The demo |
| `examples/shop` | Code that keeps its promises, and the same code with the bug in `broken/` |

## Tests

```sh
npm test                                              # types, then everything that needs no browser
npx playwright install chromium && npm run test:browser   # the same claims in a real Chromium
```
