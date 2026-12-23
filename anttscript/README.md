# AnTTScript

Typed promises for UI. You write what a screen must always do as ordinary TypeScript calls, and a checker holds the screen to them before anyone sees it.

> [!NOTE]
> This is an independent project. It isn't made, reviewed or endorsed by Anthropic. It lives in a fork of [Rattle](../README.md), whose ideas it borrows, and it changes none of Rattle's code. Rattle and AnTT are Anthropic's, under [their licence](../LICENSE) and [notices](../NOTICE). This folder is under the [Apache License 2.0](LICENSE) too, with its own [notice](NOTICE).

```sh
sh start         # installs, then opens the demo at http://localhost:4321
```

The fork also holds all of Rattle. To get only this folder:

```sh
git clone --filter=blob:none --sparse https://github.com/Chibionos/AnTTScript
cd AnTTScript && git sparse-checkout set anttscript && sh anttscript/start
```

You need Node 22.18 or newer. The demo works with no AI. To let Claude build the screens, run `ant auth login`, or set `ANTHROPIC_API_KEY` ([ant CLI](https://platform.claude.com/docs/en/cli-sdks-libraries/cli/quickstart)). `ANTT_MODEL` picks another model.

![A checkout with Cancel pushed off a 320 pixel screen, circled](docs/refused.png)

*Drawn by the checker from its own layout. It isn't a browser screenshot.*

## Every Rattle construct on a frontend

<!-- constructs -->
63 constructs: 42 are checked with a runnable example, and for 15 of these the example is also proved for every input. Another 5 are part of the tools, and 16 aren't available. [The guide](GUIDE.md) has the code for each.

### Contracts

| Rattle | Here | A bug it catches | Status |
| --- | --- | --- | --- |
| [`requires`](GUIDE.md#requires) | [`arrow-keys`](examples/constructs/src/arrow-keys.ts) | Pressing Down on the last menu row selects a row that isn't there. | Proved for every input. Checked on 204 cases |
| [`ensures`](GUIDE.md#ensures) | [`drag`](examples/constructs/src/drag.ts) | Dragging an item onto another one makes the other one vanish. | Proved for every input. Checked on 282 cases, a sample |
| [Named clauses](GUIDE.md#named-clauses) | [`gallery`](examples/shop/src/gallery.ts) | Deleting a photo leaves the wrong one selected. The report names the rule that broke. | Proved for every input. Checked on 384 cases |
| [`#[total]`](GUIDE.md#total) | [`saved-theme`](examples/constructs/src/saved-theme.ts) | A saved setting that isn't JSON leaves the page blank. | Checked on 4 cases |
| [`total_if`](GUIDE.md#total_if) | [`chart-axis`](examples/constructs/src/chart-axis.ts) | A chart with small steps freezes the tab. | Checked on 130 cases |
| [`#[never_panics]`, `panics_only_if`](GUIDE.md#never_panics-panics_only_if) | [`price-label`](examples/constructs/src/price-label.ts) | A free item crashes the page. | Checked on 20 cases |
| [`x.old`, `x.new` for a `&mut`](GUIDE.md#xold-xnew-for-a-mut) | [`select-all`](examples/constructs/src/select-all.ts) | "Select all" flips each row, so ticked ones get unticked. | Checked on 259 cases |
| [Snapshots, `Seen`](GUIDE.md#snapshots-seen) | [`select-all`](examples/constructs/src/select-all.ts) | The same one: a promise needs the count from before the change. | Checked on 259 cases |
| [Ghost parameters](GUIDE.md#ghost-parameters) |  |  | Not available |
| [Closure contracts](GUIDE.md#closure-contracts) | [`arrow-keys`](examples/constructs/src/arrow-keys.ts) | The menu's own `select` is called one row past the end. | Proved for every input. Checked on 204 cases |
| [Contracts on `async` code](GUIDE.md#contracts-on-async-code) | [`autosave`](examples/constructs/src/autosave.ts) | "Saved" pops up over the next note, after the first one was closed. | Checked on 9 cases, a sample |
| [IO clauses, `always io` and `ensures io`](GUIDE.md#io-clauses-always-io-and-ensures-io) | [`upload`](examples/constructs/src/upload.ts) | An upload fails, and the spinner turns for ever. | Checked on 9 cases, a sample |
| [Declared effects, `#[unconfined]`](GUIDE.md#declared-effects-unconfined) | [`greeting`](examples/constructs/src/greeting.ts) | The greeting reads the clock while drawing, so the server says "Good morning" and the browser says "Hello". | Checked by reading the code |
| [Contracts in macros](GUIDE.md#contracts-in-macros) | [`shared-rules`](examples/constructs/src/shared-rules.ts) | A timeline shows the oldest note first. | Proved for every input. Checked on 1,111 cases |
| [Specifications, the `specs/` folder](GUIDE.md#specifications-the-specs-folder) | [`theme-colors`](examples/constructs/src/theme-colors.ts) | Grey text on a pale page is too faint to read. | Checked on 2 cases |
| [Constants, checked as they compile](GUIDE.md#constants-checked-as-they-compile) | [`theme-colors`](examples/constructs/src/theme-colors.ts) | The same faint text, found from the theme alone. A law with no arguments has one case, so the check covers all of it. | Checked on 2 cases |
| [Raw ownership, `requires*` and `ensures*`](GUIDE.md#raw-ownership-requires-and-ensures) |  |  | Not available |
| [Claims about hashes](GUIDE.md#claims-about-hashes) |  |  | Not available |

### Types

| Rattle | Here | A bug it catches | Status |
| --- | --- | --- | --- |
| [Invariants, `ghost` fields](GUIDE.md#invariants-ghost-fields) | [`search`](examples/shop/src/search.ts) | A slow reply for "ca" replaces the results for "cat". | Proved for every input. Checked on 9,983 cases, a sample |
| [Models](GUIDE.md#models) | [`todo-store`](examples/constructs/src/todo-store.ts) | A deleted to-do leaves an empty row behind. | Checked on 116 cases |
| [Trait laws](GUIDE.md#trait-laws) | [`row-memo`](examples/constructs/src/row-memo.ts) | A row keeps its tick after you select another one, because `React.memo` was told nothing changed. | Proved for every input. Checked on 5,832 cases |
| [Named impls](GUIDE.md#named-impls) | [`sorting`](examples/constructs/src/sorting.ts) | Items with the same price swap places each time the list is sorted. | Proved for every input. Checked on 6,750 cases |
| [Ghost members of a trait](GUIDE.md#ghost-members-of-a-trait) |  |  | Not available |
| [Generic code, checked once](GUIDE.md#generic-code-checked-once) | [`drag`](examples/constructs/src/drag.ts) | The vanishing item, whatever the list holds. | Proved for every input. Checked on 282 cases, a sample |
| [Enums and `match`](GUIDE.md#enums-and-match) | [`page-state`](examples/constructs/src/page-state.ts) | Someone adds an error state, and the page shows nothing when a request fails. | Checked by TypeScript |
| [`Slot`, room with nothing in it yet](GUIDE.md#slot-room-with-nothing-in-it-yet) |  |  | Not available |
| [Type sizes, `dyn`, monomorphization](GUIDE.md#type-sizes-dyn-monomorphization) |  |  | Not available |

### Ownership

| Rattle | Here | A bug it catches | Status |
| --- | --- | --- | --- |
| [Linear types](GUIDE.md#linear-types) | [`payment`](examples/constructs/src/payment.ts) | A retry sends a payment that may have gone through already. | Checked by reading the code |
| [A linear value that has to be handed back](GUIDE.md#a-linear-value-that-has-to-be-handed-back) | [`chat-room`](examples/constructs/src/chat-room.ts) | Closing a chat panel never leaves the room, so messages keep arriving. | Checked by reading the code |
| [`Drop` types, used at most once](GUIDE.md#drop-types-used-at-most-once) | [`undo`](examples/constructs/src/undo.ts) | "Undo" runs twice and takes back an older change too. | Checked by reading the code |
| [Destructors](GUIDE.md#destructors) | [`upload`](examples/constructs/src/upload.ts) | The endless spinner. `using` ends it on every way out. | Checked on 9 cases, a sample |
| [Shared borrows, `&`](GUIDE.md#shared-borrows) | [`leaderboard`](examples/constructs/src/leaderboard.ts) | Sorting the leaderboard also reorders the list beside it, which shares the same array. | Proved for every input. Checked on 1,741 cases, a sample |
| [Lifetimes and the borrow checker](GUIDE.md#lifetimes-and-the-borrow-checker) | [`draft`](examples/constructs/src/draft.ts) | "Undo" history changes by itself, because it kept the draft it was lent. | Checked by reading the code |
| [Pinning, `pin`](GUIDE.md#pinning-pin) |  |  | Not available |
| [`Rc` cycles, leaks and allocators](GUIDE.md#rc-cycles-leaks-and-allocators) |  |  | Not available |

### Numbers and lists

| Rattle | Here | A bug it catches | Status |
| --- | --- | --- | --- |
| [Overflow](GUIDE.md#overflow) | [`next-message`](examples/constructs/src/next-message.ts) | A very large message id rounds to its neighbour, and a message is skipped. | Proved for every input. Checked on 5 cases |
| [Whole numbers](GUIDE.md#whole-numbers) | [`tax`](examples/constructs/src/tax.ts) | Tax worked out with 1.08 is a cent off for some prices, since JavaScript can't hold 1.08 exactly. | Proved for every input. Checked on 4 cases |
| [Division](GUIDE.md#division) | [`progress`](examples/constructs/src/progress.ts) | An upload with no files shows "NaN%". | Proved for every input. Checked on 10 cases |
| [List bounds](GUIDE.md#list-bounds) | [`carousel`](examples/constructs/src/carousel.ts) | Next on the last slide shows "undefined". | Proved for every input. Checked on 102 cases |
| [Casts](GUIDE.md#casts) | [`sort-menu`](examples/constructs/src/sort-menu.ts) | An old link says sort=popular, a cast lets it in, and the list comes up empty. | Checked by reading the code |
| [NaN, `MaybeNan`](GUIDE.md#nan-maybenan) | [`quantity`](examples/constructs/src/quantity.ts) | An empty quantity box makes the total "$NaN". | Checked on 16 cases |
| [Shifts](GUIDE.md#shifts) |  |  | Part of the tools |
| [SIMD](GUIDE.md#simd) |  |  | Not available |

### Proofs

| Rattle | Here | A bug it catches | Status |
| --- | --- | --- | --- |
| [`prove!`](GUIDE.md#prove) | [`split-bill`](examples/constructs/src/split-bill.ts) | Three people split $10.00 and pay $9.99. | Checked on 12 cases |
| [Loop invariants](GUIDE.md#loop-invariants) | [`split-bill`](examples/constructs/src/split-bill.ts) | The same missing cent, found on the turn that loses it. | Checked on 12 cases |
| [Loop measures](GUIDE.md#loop-measures) | [`pages`](examples/constructs/src/pages.ts) | A page size of 0 freezes the tab. | 1 of 2 promises proved for every input. Checked on 16 cases |
| [Recursion that ends](GUIDE.md#recursion-that-ends) | [`replies`](examples/constructs/src/replies.ts) | Counting nested replies calls itself on the same reply for ever. | Checked on 9,363 cases, a sample |
| [Holes, `?`](GUIDE.md#holes) | [`initials`](examples/constructs/unfinished/initials.ts) |  | Part of the tools |
| [Axioms](GUIDE.md#axioms) | [`inbox`](examples/constructs/src/inbox.ts) | The inbox opens an old mail, because it relied on an order that nobody wrote down. | Checked on 351 cases |
| [Proof tactics](GUIDE.md#proof-tactics) |  |  | Part of the tools |
| [Proof terms, checked by a small kernel](GUIDE.md#proof-terms-checked-by-a-small-kernel) |  |  | Part of the tools |
| [Proofs by hand, lemmas, separation logic](GUIDE.md#proofs-by-hand-lemmas-separation-logic) |  |  | Not available |
| [Starting with no proofs, dialects](GUIDE.md#starting-with-no-proofs-dialects) |  |  | Part of the tools |

### Concurrency

| Rattle | Here | A bug it catches | Status |
| --- | --- | --- | --- |
| [Every order of events](GUIDE.md#every-order-of-events) | [`search`](examples/shop/src/search.ts) | The slow reply again. It takes a reply that arrives after two more letters were typed. | Proved for every input. Checked on 9,983 cases, a sample |
| [`Send` and `Sync`](GUIDE.md#send-and-sync) | [`to-worker`](examples/constructs/src/to-worker.ts) | A job with a callback in it crashes on its way to a worker. | Checked by TypeScript |
| [Lock levels, no deadlock](GUIDE.md#lock-levels-no-deadlock) |  |  | Not available |
| [Atomics, ghost algebras](GUIDE.md#atomics-ghost-algebras) |  |  | Not available |

### Down to the machine

| Rattle | Here | A bug it catches | Status |
| --- | --- | --- | --- |
| [Foreign functions](GUIDE.md#foreign-functions) | [`order-reply`](examples/constructs/src/order-reply.ts) | The server sends a null price, and the order shows $0.00. | Checked on 60 cases |
| [`unsafe`](GUIDE.md#unsafe) | [`Checkout`](examples/shop/src/Checkout.tsx) | A raw style paints Pay in a color that isn't in the theme. | Checked by reading the code |
| [A panic aborts](GUIDE.md#a-panic-aborts) |  |  | Not available |
| [Running out of stack or heap](GUIDE.md#running-out-of-stack-or-heap) |  |  | Not available |
| [Inline assembly, `asm fn`](GUIDE.md#inline-assembly-asm-fn) |  |  | Not available |
| [Proofs down to machine code](GUIDE.md#proofs-down-to-machine-code) |  |  | Not available |
<!-- /constructs -->

## The demo

Ask for any change to a checkout, fair or not. A new screen appears only if it keeps every promise at all 1,601 widths from 320 to 1920 pixels, while ready and while paying. A bad one is refused, the stage slides to the width where it breaks, and the builder gets the findings and tries again, up to three more times. The old screen stays up the whole time.

- The checks run on whatever was made. Nothing is scripted, and hand edits go through the same path.
- With no AI, a small built-in builder answers. It isn't an AI, it knows set phrases, and the page says so.
- The AI hears the promises only after it breaks one. It gets no tools, and its reply is read as data.
- The AI is asked to follow unfair requests literally, because the host is what's being tested.

## Adding it to a project

**[Is it ready for production?](PRODUCTION.md) Not yet.** That page lists what is met, what isn't, and what has never been run. [What comes next](PLAN.md).

Nothing is on npm yet, so for now this takes a copy of this repo. `npm run pack` writes the packages to `.antt/packages`. In your project:

```sh
npm install --save-dev /path/to/anttscript/.antt/packages/anttscript-*.tgz
npx antt init
```

`antt init` changes no component. It writes a small config, an `antt` script, [a skill for coding agents](packages/checker/skill/SKILL.md) and a list of today's findings, so that only new ones fail. Then there are three ways in, and each works without the others:

| | What it does | How long it takes |
| --- | --- | --- |
| **[Rules nobody has to write](RULES.md)** | 19 likely bugs that browsers, React and ARIA already define. `npx antt rules` | 5 to 12 seconds for about 2,000 files |
| **[A component over time](LIFE.md)** | You name what a person can do, and it tries every order of three acts | About 3 seconds for a component |
| **Promises** | What a function, its data or a screen must always do. The next section | About a second for a small folder |

### In the build and the editor

A broken promise can stop a Vite build the way a type error does, and cover the page in the dev server:

```ts
// vite.config.ts
import { antt } from "anttscript-checker/vite";
export default defineConfig({ plugins: [react(), antt()] });
```

It runs the rules and the promises about functions and data beside the build, and takes the promises out of the result: a file with promises builds to the same bytes as one without. A build with `NODE_ENV` set to something other than production keeps `requires`, which then throws when a caller breaks it. Components, layout, pictures and proofs take longer, so they stay with `antt check` in CI.

ESLint shows the same at its line, in any editor that runs it:

```js
// eslint.config.js
import antt from "anttscript-checker/eslint";
export default [antt.configs.recommended];
```

[`ci/for-your-project.yml`](ci/for-your-project.yml) is a GitHub workflow to copy into your project.

For Next.js and other builds, put `antt quick && ` before the build command. It does the same checks and stops on the same things. Client components of a Next.js app also work with [`life`](LIFE.md#nextjs).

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
| `total`, `throwsOnlyIf`, `decreases` | When it finishes, and when it may throw | The same, with a limit on steps |
| `claim`, `exact` | What is true halfway, and that arithmetic is exact | The same |
| `calls`, `canceled` | What it calls through its arguments, and what it does once canceled | The same, with stand-ins that answer or fail, stopped at each wait |
| `order`, `equality`, `guard` | That a sort, a comparison or a test of outside data is sound | The same, on pairs, triples and damaged values |
| `Once`, `AtMostOnce`, `lend` | How often a value is used, and that a loan isn't kept | Reads every path of the code |
| `effects` | What it touches: network, storage, clock and so on | Reads the code and everything it calls |
| `assume`, `todo` | What is taken on trust, and what isn't written yet | Listed in every report. A `todo` never passes |
| `keeps` | What every value of a type keeps | The same, plus every short run of events |
| `law` | What holds for all arguments | The same |
| `policy` | Who may see a field | Marks the field and looks for it in the output |
| `contract` with `life` | What a component keeps in any order of use | In jsdom, every order of up to three acts. [More](LIFE.md) |
| `contract` with the rest | Pictures, tokens, layout, touch and centering | A real browser, at every width in the range |
| `measures` and `taste` | Contrast, spacing steps, one main action and more, and what only a person can say | A real browser, then a person. [More](TASTE.md) |

```sh
npx antt check examples/shop/src               # every promise in a folder
npx antt check examples/shop/src --base main   # and compare pictures with main
npx antt quick examples/shop/src               # only what is fast enough for every save
npx antt rules examples/shop/src               # only the rules nobody has to write
npx antt look examples/shop/src ready          # one look as a PNG, for an AI to see
npx antt strip file.ts                         # the file with its promises removed
```

`antt check` ends with 0 when all was kept, 1 when something broke, 2 when something couldn't be checked, and 3 when a changed picture or a question of taste waits for a person. It lists what wasn't kept, and `--verbose` lists the rest. A promise whose case never came up counts as not checked, and never as kept.

**Each promise says what stands behind it:** proved, checked on cases, read in the code, run in a browser, judged by a model or approved by a person. One that needs a browser isn't verified until a browser has run it, and lapses when the component, its fonts, its tokens or the browser change. [How that works, and how taste fits in](TASTE.md)

## Proving

The checker tries small cases. `antt-prove` shows that a promise holds for every input, where it can:

```sh
npx antt-prove examples/shop/src    # 7 of 7 proved
```

It turns a function and its promises into a formula, and asks the solver Z3 for an input that breaks one. "Proved" means that there is none. "Not proved" doesn't mean false. It often means that the function is outside the part of TypeScript it reads: plain functions over numbers, booleans, text compared whole, lists and objects, with no waiting, no classes and few of the built-in methods.

A proof takes some things as true, and prints them: that numbers are whole, for one. It also rests on Z3, on this project's translation of TypeScript, and on the types being right. To test the translation, 36 pieces of code are run in JavaScript and in the formula, and have to agree. Rattle's own proofs are checked by a small kernel, and these aren't.

For layouts, `packages/prover` also proves that a generated checkout fits for every order. Those proofs come with a certificate that a few lines of exact arithmetic check again.

## Real bugs

**On 40 bugs from projects it hadn't seen, promises catch 9, and the built-in rules none.** [How that was measured, with false alarms, time and what the agent skill gave](EVIDENCE.md).

Before that, we took 40 bug fixes from Excalidraw, Mantine, React Select and Radix Primitives, by a rule set before reading them. In small copies, promises catch 13. We knew each bug when we wrote its promise, so this shows what the tool can find, not what people would have caught. [All 40, with the ones it misses](examples/real-bugs/README.md).

## Pull requests

[`anttscript.yml`](ci/anttscript.yml) runs on each pull request once you copy it into place with `cp anttscript/ci/anttscript*.yml .github/workflows/`. It draws every look from the merge base and from the new commit, in one job and one browser, and posts one comment with the pictures, the exact tokens, the widths and the promises.

- **Any difference waits for a person.** The `AnTTScript` status stays pending until someone who didn't write the change approves that exact commit. Bots never count, and neither do accounts listed in the `ANTT_AGENTS` repository variable. Make the status required in branch protection.
- **No pile of pictures.** They sit in one commit on a branch like `antt/pr-12`, replaced each time and deleted when the pull request closes.
- **What it trusts.** The pull request's own job writes the report, so someone who can change `packages/checker` or the workflows can fake one. Give those paths a code owner.

The Chrome extension puts before, after and difference under the matching line of the contract file, and keeps the whole report in a panel. It only reads.

```sh
npm run extension    # then chrome://extensions, Developer mode, Load unpacked, packages/extension/dist
```

It isn't in any store. Its placement was tested on copies of GitHub's diff table written by hand, not on the live site.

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

## Packages

| Folder | What it is |
| --- | --- |
| `packages/anttscript` | `anttscript`: the typed promises, and five layout parts for React |
| `packages/checker` | `anttscript-checker`, for development only: the `antt` command |
| `packages/screen` | `anttscript-screen`: reads, lays out and checks generated screens |
| `packages/prover` | `anttscript-prover`: the `antt-prove` command, and proofs that a layout fits every order |
| `packages/extension` | The Chrome extension for pull requests |
| `apps/checkout-demo` | The demo |
| `examples/rules`, `examples/life` | Each built-in rule, and a component over time, each with a broken twin |
| `examples/taste` | Measured limits, a question of taste, and made-up screens that were approved or rejected |
| `examples/constructs` | One small file for each construct, with its bug in `broken/` |
| `examples/real-bugs`, `examples/fresh-bugs` | 40 real bug fixes each, and small copies of the ones it catches |
| `examples/shop` | A small shop, with the same bugs people ship in `broken/` |

The first three are ready to be npm packages, and **none has been published**. `npm run test:packages` packs them, installs them into an empty project with npm and with Bun, and uses them there. The tests of the library, checker, screen and prover packages also pass under Bun 1.4.5: `npm run test:bun`. The exception is a component over time, which needs jsdom, and so Node. It starts Bun once for each test file, as Node does.

## Tests

```sh
npm test                  # types, then everything that needs no browser
npm run test:packages     # the packed packages, with npm and Bun
sh start test             # npm test, then the same claims in a real Chromium
```

**The Chromium tests haven't run yet.** They are written, and they need a machine that may start a browser. Until they pass, treat what this page says about pictures, styles and layout of React components as untested. The layout of generated screens is checked without a browser, but whether Chrome draws them where the checker says is one of those tests.
