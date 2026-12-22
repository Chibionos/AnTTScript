<!-- Written by guide/build.ts after it ran every example. Edit guide/constructs.ts instead. -->
# Every Rattle construct on a frontend

This goes through [Rattle's guide](../rattle/docs/GUIDE.md) and [reference](../rattle/docs/REFERENCE.md), and shows what each construct becomes in TypeScript for a web page.

**Checked** means tried on small cases, or read along every path. It isn't a proof.

**Proved** means that a solver, Z3, showed it for every input of the type. That rests on Z3, on this project's own translation of TypeScript, on the types being right, and on what each proof says it takes as true. Rattle's proofs are checked by a small kernel and reach down to machine code. These don't.

Where a construct doesn't carry over, this says why.

Each example has a twin in `broken/` with the bug in it. What the checker said about that twin is copied below by the script that wrote this page.

```sh
npx antt check examples/constructs/src      # all kept
npx antt check examples/constructs/broken   # each bug, with the case that shows it
npx antt-prove examples/constructs/src      # what holds for every input
```

## Contracts

### `requires`

Rattle ([docs](../rattle/docs/../../README.md#overview)):

```rattle
requires { index < length self.now }
```

Here, in [`examples/constructs/src/arrow-keys.ts`](examples/constructs/src/arrow-keys.ts):

```ts
requires(Number.isInteger(at) && 0 <= at && at < rows.length);
```

**The bug:** Pressing Down on the last menu row selects a row that isn't there.

**What the checker says** about [the broken one](examples/constructs/broken/arrow-keys.ts):

```text
select was called in a way it does not allow. Given: ["down",0,[""]]
```

**Proved for every input. Checked on 204 cases.** The proof takes as true that numbers are whole, that numbers stay small enough to be exact.

### `ensures`

Rattle ([docs](../rattle/docs/REFERENCE.md#contracts)):

```rattle
ensures { self.new ≡ self.old ++ [ value ] }
```

Here, in [`examples/constructs/src/drag.ts`](examples/constructs/src/drag.ts):

```ts
ensures<T[]>({ landed: r => r[to] === list[from]
```

**The bug:** Dragging an item onto another one makes the other one vanish.

**What the checker says** about [the broken one](examples/constructs/broken/drag.ts):

```text
it broke "losesNothing". Given: [["b","a"],1,0]
```

**Proved for every input. Checked on 282 cases, a sample.** The proof takes as true that numbers are whole.

### Named clauses

Rattle ([docs](../rattle/docs/REFERENCE.md#each-clause)):

```rattle
ensures sum { result.0 + result.1 ≡ n }
```

Here, in [`examples/shop/src/gallery.ts`](examples/shop/src/gallery.ts):

```ts
cleared: r => g.selected !== i || r.selected === null
```

**The bug:** Deleting a photo leaves the wrong one selected. The report names the rule that broke.

**What the checker says** about [the broken one](examples/shop/broken/gallery.ts):

```text
the result breaks "inRange", which every Gallery must keep. Given: [{"photos":[{"id":"a"}],"selected":0},0]
```

**Proved for every input. Checked on 384 cases.** The proof takes as true that numbers are whole, that numbers stay small enough to be exact.

### `#[total]`

Rattle ([docs](../rattle/docs/REFERENCE.md#contracts)):

```rattle
#[total]
```

Here, in [`examples/constructs/src/saved-theme.ts`](examples/constructs/src/saved-theme.ts):

```ts
total();
```

**The bug:** A saved setting that isn't JSON leaves the page blank.

**What the checker says** about [the broken one](examples/constructs/broken/saved-theme.ts):

```text
it threw SyntaxError: Unexpected end of JSON input. Given: [""]
```

**Checked on 4 cases.**

### `total_if`

Rattle ([docs](../rattle/docs/REFERENCE.md#each-clause)):

```rattle
total_if { forever ≡ false }
```

Here, in [`examples/constructs/src/chart-axis.ts`](examples/constructs/src/chart-axis.ts):

```ts
total(step > 0);
```

**The bug:** A chart with small steps freezes the tab.

**What the checker says** about [the broken one](examples/constructs/broken/chart-axis.ts):

```text
it was still going after 200,000 steps. Given: [0,1]
```

**Checked on 130 cases.**

### `#[never_panics]`, `panics_only_if`

Rattle ([docs](../rattle/docs/REFERENCE.md#each-clause)):

```rattle
panics_only_if { n ≡ 0 }
```

Here, in [`examples/constructs/src/price-label.ts`](examples/constructs/src/price-label.ts):

```ts
throwsOnlyIf(cents < 0);
```

**The bug:** A free item crashes the page.

**What the checker says** about [the broken one](examples/constructs/broken/price-label.ts):

```text
it threw RangeError: a price can't be negative. Given: [0]
```

**Checked on 20 cases.** `throwsOnlyIf(false)` is `#[never_panics]`.

### `x.old`, `x.new` for a `&mut`

Rattle ([docs](../rattle/docs/REFERENCE.md#contracts)):

```rattle
self.new ≡ self.old ++ [ value ]
```

Here, in [`examples/constructs/src/select-all.ts`](examples/constructs/src/select-all.ts):

```ts
const before = ghost(() => rows.filter(r => r.checked).length);
```

**The bug:** "Select all" flips each row, so ticked ones get unticked.

**What the checker says** about [the broken one](examples/constructs/broken/select-all.ts):

```text
it broke "allOrNone". Given: [[{"id":"a","checked":true},{"id":"b","checked":false}]]
```

**Checked on 259 cases.**

### Snapshots, `Seen`

Rattle ([docs](../rattle/docs/REFERENCE.md#empty-slots-and-snapshots)):

```rattle
let before = Seen::of(&x)
```

Here, in [`examples/constructs/src/select-all.ts`](examples/constructs/src/select-all.ts):

```ts
reveal(before)
```

**The bug:** The same one: a promise needs the count from before the change.

**What the checker says** about [the broken one](examples/constructs/broken/select-all.ts):

```text
it broke "allOrNone". Given: [[{"id":"a","checked":true},{"id":"b","checked":false}]]
```

**Checked on 259 cases.** A ghost value lives inside one function. Rattle can also keep a snapshot in a field, and this can't.

### Ghost parameters

Rattle ([docs](../rattle/docs/REFERENCE.md#each-clause)):

```rattle
ghost limit: { ℕ }
```

**Not available.** A caller would have to name a value that never runs, and a plain TypeScript call has no place for one. A `law` with one more argument covers many uses.

### Closure contracts

Rattle ([docs](../rattle/docs/REFERENCE.md#each-clause)):

```rattle
let next = |n: u8| -> u8 requires { n < 9 } ensures { result ≡ n + 1 } { n + 1 };
```

Here, in [`examples/constructs/src/arrow-keys.ts`](examples/constructs/src/arrow-keys.ts):

```ts
const select = (i: number): string => { requires(0 <= i && i < rows.length); return rows[i]!; };
```

**The bug:** The menu's own `select` is called one row past the end.

**What the checker says** about [the broken one](examples/constructs/broken/arrow-keys.ts):

```text
select was called in a way it does not allow. Given: ["down",0,[""]]
```

**Proved for every input. Checked on 204 cases.** The proof takes as true that numbers are whole, that numbers stay small enough to be exact. There is no `Unconditional`: a function type can't say that a callback has no `requires`.

### Contracts on `async` code

Rattle ([docs](../rattle/docs/REFERENCE.md#each-clause)):

```rattle
canceled { n.new ≡ n.old }
```

Here, in [`examples/constructs/src/autosave.ts`](examples/constructs/src/autosave.ts):

```ts
canceled({ quiet: later => later.length === 0 });
```

**The bug:** "Saved" pops up over the next note, after the first one was closed.

**What the checker says** about [the broken one](examples/constructs/broken/autosave.ts):

```text
it was canceled while waiting, and then it broke "quiet". Given: ["","a signal","a function that fails","a function"]
```

**Checked on 9 cases, a sample.** In Rattle a future is dropped. Here an `AbortSignal` fires, at each place where the function waits on an argument.

### IO clauses, `always io` and `ensures io`

Rattle ([docs](../rattle/docs/REFERENCE.md#each-clause)):

```rattle
always io { specs.Own (λ calls. length calls ≤ 1) io.log }
```

Here, in [`examples/constructs/src/upload.ts`](examples/constructs/src/upload.ts):

```ts
calls({ end: { spinnerOff: log => log.findLast(c => c.name === "set")?.args[0] === false } });
```

**The bug:** An upload fails, and the spinner turns for ever.

**What the checker says** about [the broken one](examples/constructs/broken/upload.ts):

```text
it is done, and it broke "spinnerOff". Given: ["","a function that fails","a function"]
```

**Checked on 9 cases, a sample.** The log holds calls through the function's own arguments, not every call the browser makes. There is no `requires io`.

### Declared effects, `#[unconfined]`

Rattle ([docs](../rattle/docs/REFERENCE.md#contracts)):

```rattle
#[unconfined]
```

Here, in [`examples/constructs/src/greeting.ts`](examples/constructs/src/greeting.ts):

```ts
effects({ later: ["storage"] });
```

**The bug:** The greeting reads the clock while drawing, so the server says "Good morning" and the browser says "Hello".

**What the checker says** about [the broken one](examples/constructs/broken/greeting.ts):

```text
it uses new Date() while it runs, and doesn't say "clock".
```

**Checked by reading the code.** Rattle assumes no IO unless you say so. Here you ask for that rule by writing `effects`. A library whose code can't be read is reported as not checked.

### Contracts in macros

Rattle ([docs](../rattle/docs/MACROS.md)):

```rattle
requires { count < $limit }
```

Here, in [`examples/constructs/src/shared-rules.ts`](examples/constructs/src/shared-rules.ts):

```ts
ensures<readonly Note[]>({ ...newestFirst, ...sameLength(notes.length) });
```

**The bug:** A timeline shows the oldest note first.

**What the checker says** about [the broken one](examples/constructs/broken/shared-rules.ts):

```text
it broke "newestFirst". Given: [[{"at":1,"pinned":true},{"at":0,"pinned":true}]]
```

**Proved for every input. Checked on 1,111 cases.** The proof takes as true that numbers are whole, that numbers stay small enough to be exact. Rules are ordinary values, so a function makes them and no macro is needed.

### Specifications, the `specs/` folder

Rattle ([docs](../rattle/docs/GUIDE.md#contracts)):

```rattle
larger x y = cond (ltb x y) y x
```

Here, in [`examples/constructs/src/theme-colors.ts`](examples/constructs/src/theme-colors.ts):

```ts
const contrast = (a: Color, b: Color): number =>
```

**The bug:** Grey text on a pale page is too faint to read.

**What the checker says** about [the broken one](examples/constructs/broken/theme-colors.ts):

```text
it is false for this case. Given: []
```

**Checked on 2 cases.** A specification here is a TypeScript function. It runs, so it is less abstract than AnTT's, and anyone on the team can read it.

### Constants, checked as they compile

Rattle ([docs](../rattle/docs/REFERENCE.md#contracts)):

> What the compiler computes, such as a constant or an array's length, is run and not proved.

Here, in [`examples/constructs/src/theme-colors.ts`](examples/constructs/src/theme-colors.ts):

```ts
law("text is readable on the page", () => contrast(theme.text, theme.page) >= 4.5);
```

**The bug:** The same faint text, found from the theme alone. A law with no arguments has one case, so the check covers all of it.

**What the checker says** about [the broken one](examples/constructs/broken/theme-colors.ts):

```text
it is false for this case. Given: []
```

**Checked on 2 cases.**

### Raw ownership, `requires*` and `ensures*`

Rattle ([docs](../rattle/docs/REFERENCE.md#each-clause)):

```rattle
requires* { specs.bytes_at place size }
```

**Not available.** It says who owns raw memory. JavaScript has none to own.

### Claims about hashes

Rattle ([docs](../rattle/docs/REFERENCE.md#each-clause)):

```rattle
result ≡ file ⊎ Collide result file
```

**Not available.** It is advice for stating what a hash shows. Nothing here reasons about hashes.

## Types

### Invariants, `ghost` fields

Rattle ([docs](../rattle/docs/REFERENCE.md#invariants-and-models)):

```rattle
ghost even: { n % 2 ≡ 0 }
```

Here, in [`examples/shop/src/search.ts`](examples/shop/src/search.ts):

```ts
fresh: s => s.view.kind !== "ready" || s.view.from === s.query,
```

**The bug:** A slow reply for "ca" replaces the results for "cat".

**What the checker says** about [the broken one](examples/shop/broken/search.ts):

```text
the result breaks "fresh", which every Search must keep. Given: [{"query":"","view":{"kind":"loading"}},{"kind":"arrived","from":"a","results":[]}]
```

**Proved for every input. Checked on 9,983 cases, a sample.**

### Models

Rattle ([docs](../rattle/docs/REFERENCE.md#invariants-and-models)):

```rattle
ghost Even = { λ n. n };
```

Here, in [`examples/constructs/src/todo-store.ts`](examples/constructs/src/todo-store.ts):

```ts
const list = (s: Store): string[] =>
```

**The bug:** A deleted to-do leaves an empty row behind.

**What the checker says** about [the broken one](examples/constructs/broken/todo-store.ts):

```text
it broke "restStays". Given: [{"order":["a"],"text":{"a":""}},"a"]
```

**Checked on 116 cases.** A model is a function that only promises call, so a bundler drops it.

### Trait laws

Rattle ([docs](../rattle/docs/GUIDE.md#other-features)):

> A handwritten `PartialEq` or `Ord` impl has to prove that it's lawful

Here, in [`examples/constructs/src/row-memo.ts`](examples/constructs/src/row-memo.ts):

```ts
equality<RowProps>("sameRow", sameRow, rowText);
```

**The bug:** A row keeps its tick after you select another one, because `React.memo` was told nothing changed.

**What the checker says** about [the broken one](examples/constructs/broken/row-memo.ts):

```text
it calls the first two the same, and they look different. Given: [{"id":"","label":"","selected":true},{"id":"","label":"","selected":false},{"id":"","label":"","selected":false}]
```

**Proved for every input. Checked on 5,832 cases.**

### Named impls

Rattle ([docs](../rattle/docs/GUIDE.md#other-features)):

```rattle
impl Ord for Point as ByX
```

Here, in [`examples/constructs/src/sorting.ts`](examples/constructs/src/sorting.ts):

```ts
order<Item>("byPrice", byPrice);
```

**The bug:** Items with the same price swap places each time the list is sorted.

**What the checker says** about [the broken one](examples/constructs/broken/sorting.ts):

```text
swapping the first two doesn't swap the answer. Given: [{"name":"","cents":0},{"name":"","cents":0},{"name":"","cents":0}]
```

**Proved for every input. Checked on 6,750 cases.** The proof takes as true that numbers are whole, that numbers stay small enough to be exact. Each order is a function with its own name and its own `order` promise.

### Ghost members of a trait

Rattle ([docs](../rattle/docs/REFERENCE.md#invariants-and-models)):

```rattle
ghost value: { Self → ℕ };
```

**Not available.** An interface has no body to hold a promise, and the checker doesn't collect the objects that fit one.

### Generic code, checked once

Rattle ([docs](../rattle/docs/REFERENCE.md#generic-code-is-compiled-once)):

> It is also proved once, for every type that meets its bounds.

Here, in [`examples/constructs/src/drag.ts`](examples/constructs/src/drag.ts):

```ts
export function move<T>(list: readonly T[], from: number, to: number): T[] {
```

**The bug:** The vanishing item, whatever the list holds.

**What the checker says** about [the broken one](examples/constructs/broken/drag.ts):

```text
it broke "losesNothing". Given: [["b","a"],1,0]
```

**Proved for every input. Checked on 282 cases, a sample.** The proof takes as true that numbers are whole. A few different values stand for `T`. The report calls that a sample.

### Enums and `match`

Rattle ([docs](../rattle/docs/REFERENCE.md#a-type-is-linear-unless-it-has-drop)):

> A `match` uses up a linear enum only if each arm takes its linear fields.

Here, in [`examples/constructs/src/page-state.ts`](examples/constructs/src/page-state.ts):

```ts
case "error": return `Something went wrong. ${p.message}`;
```

**The bug:** Someone adds an error state, and the page shows nothing when a request fails.

**What the checker says** about [the broken one](examples/constructs/broken/page-state.ts):

```text
Function lacks ending return statement and return type does not include 'undefined'.
```

**Checked by TypeScript.** TypeScript's unions do this by themselves. A page can't be loading and also hold results.

### `Slot`, room with nothing in it yet

Rattle ([docs](../rattle/docs/REFERENCE.md#empty-slots-and-snapshots)):

```rattle
slots: [Slot<T>; 8]
```

**Not available.** JavaScript never shows you memory that hasn't been filled in.

### Type sizes, `dyn`, monomorphization

Rattle ([docs](../rattle/docs/GUIDE.md#every-type-has-a-size)):

> Every type has a size

**Not available.** The JavaScript engine decides how values are laid out and when to specialize code. A program can't see it.

## Ownership

### Linear types

Rattle ([docs](../rattle/docs/GUIDE.md#types-are-linear-unless-they-implement-drop)):

> A value must be consumed exactly once

Here, in [`examples/constructs/src/payment.ts`](examples/constructs/src/payment.ts):

```ts
export async function pay(payment: Once<Payment>
```

**The bug:** A retry sends a payment that may have gone through already.

**What the checker says** about [the broken one](examples/constructs/broken/payment.ts):

```text
payment is used here, and it was used already.
```

**Checked by reading the code.** A `Once` can't go into an object, a list or a function that runs later, because its uses couldn't be followed there. `as` and `any` get around it, and so does code outside the checked folder.

### A linear value that has to be handed back

Rattle ([docs](../rattle/docs/REFERENCE.md#a-type-is-linear-unless-it-has-drop)):

> letting it go out of scope is an error

Here, in [`examples/constructs/src/chat-room.ts`](examples/constructs/src/chat-room.ts):

```ts
const leave = room.join(show);
```

**The bug:** Closing a chat panel never leaves the room, so messages keep arriving.

**What the checker says** about [the broken one](examples/constructs/broken/chat-room.ts):

```text
leave is never used, and it has to be used exactly once.
```

**Checked by reading the code.**

### `Drop` types, used at most once

Rattle ([docs](../rattle/docs/GUIDE.md#types-are-linear-unless-they-implement-drop)):

```rattle
#[derive(Drop)]
```

Here, in [`examples/constructs/src/undo.ts`](examples/constructs/src/undo.ts):

```ts
undo: AtMostOnce<() => void>
```

**The bug:** "Undo" runs twice and takes back an older change too.

**What the checker says** about [the broken one](examples/constructs/broken/undo.ts):

```text
undo is used here, and on some paths it was used already.
```

**Checked by reading the code.**

### Destructors

Rattle ([docs](../rattle/docs/REFERENCE.md#a-type-is-linear-unless-it-has-drop)):

```rattle
fn drop(&mut self) { .. }
```

Here, in [`examples/constructs/src/upload.ts`](examples/constructs/src/upload.ts):

```ts
using busy = spinner(set);
```

**The bug:** The endless spinner. `using` ends it on every way out.

**What the checker says** about [the broken one](examples/constructs/broken/upload.ts):

```text
it is done, and it broke "spinnerOff". Given: ["","a function that fails","a function"]
```

**Checked on 9 cases, a sample.** `using` is JavaScript's own, and a bundler rewrites it for older browsers.

### Shared borrows, `&`

Rattle ([docs](../rattle/docs/../../README.md#overview)):

```rattle
at(&self, index: usize) -> &T
```

Here, in [`examples/constructs/src/leaderboard.ts`](examples/constructs/src/leaderboard.ts):

```ts
return players.toSorted((a, b) => b.points - a.points);
```

**The bug:** Sorting the leaderboard also reorders the list beside it, which shares the same array.

**What the checker says** about [the broken one](examples/constructs/broken/leaderboard.ts):

```text
it changes its own input. Given: [[{"name":"","points":0},{"name":"","points":0}]]
```

**Proved for every input. Checked on 1,741 cases, a sample.** The proof takes as true that numbers are whole, that numbers stay small enough to be exact. Every value a function is given is frozen while it is checked, unless the function takes a ghost of the old value.

### Lifetimes and the borrow checker

Rattle ([docs](../rattle/docs/REFERENCE.md#other-rules)):

> follows a loan path by path, so returning a borrow in one branch doesn't block the others

Here, in [`examples/constructs/src/draft.ts`](examples/constructs/src/draft.ts):

```ts
lend(copy, draft => { draft.tags.push(tag); });
```

**The bug:** "Undo" history changes by itself, because it kept the draft it was lent.

**What the checker says** about [the broken one](examples/constructs/broken/draft.ts):

```text
this keeps what was only lent. Keep a copy.
```

**Checked by reading the code.** It follows one `lend` call, not every reference. In development a loan also stops working when it ends, which catches what reading misses.

### Pinning, `pin`

Rattle ([docs](../rattle/docs/GUIDE.md#pinning-and-async)):

> futures are polled through `&pin mut` references

**Not available.** Pinning stops a value from moving in memory. JavaScript never shows an address, so nothing can hold a stale one.

### `Rc` cycles, leaks and allocators

Rattle ([docs](../rattle/docs/GUIDE.md#types-are-linear-unless-they-implement-drop)):

> safe code can still leave a value in a static or an `Rc` cycle

**Not available.** The garbage collector handles cycles. A leak through a listener that was never removed is the chat room bug above.

## Numbers and lists

### Overflow

Rattle ([docs](../rattle/docs/GUIDE.md#operators-need-proofs)):

> `a + b`, `a - b`, `a * b`, `-a`: It doesn't overflow.

Here, in [`examples/constructs/src/next-message.ts`](examples/constructs/src/next-message.ts):

```ts
requires(Number.isSafeInteger(id) && id < Number.MAX_SAFE_INTEGER);
```

**The bug:** A very large message id rounds to its neighbour, and a message is skipped.

**What the checker says** about [the broken one](examples/constructs/broken/next-message.ts):

```text
9007199254740991 + 1 in after is too large to be exact. Given: [9007199254740991]
```

**Proved for every input. Checked on 5 cases.** The proof takes as true that numbers are whole.

### Whole numbers

Rattle ([docs](../rattle/docs/GUIDE.md#operators-need-proofs)):

> `a + b`, `a - b`, `a * b`, `-a`: It doesn't overflow.

Here, in [`examples/constructs/src/tax.ts`](examples/constructs/src/tax.ts):

```ts
return cents + Math.round((cents * 8) / 100);
```

**The bug:** Tax worked out with 1.08 is a cent off for some prices, since JavaScript can't hold 1.08 exactly.

**What the checker says** about [the broken one](examples/constructs/broken/tax.ts):

```text
0 * 1.08 in withTax works on a fraction, which JavaScript rounds. Given: [0]
```

**Proved for every input. Checked on 4 cases.** The proof takes as true that numbers are whole. Rattle's integers can't hold a fraction. JavaScript has one kind of number, so `exact` refuses `+`, `-` and `*` on fractions.

### Division

Rattle ([docs](../rattle/docs/GUIDE.md#operators-need-proofs)):

> `a / b`, `a % b`: `b` isn't zero and the quotient doesn't overflow.

Here, in [`examples/constructs/src/progress.ts`](examples/constructs/src/progress.ts):

```ts
if (all === 0) return 100;
```

**The bug:** An upload with no files shows "NaN%".

**What the checker says** about [the broken one](examples/constructs/broken/progress.ts):

```text
0 / 0 in percent divides by zero. Given: [0,0]
```

**Proved for every input. Checked on 10 cases.** The proof takes as true that numbers are whole.

### List bounds

Rattle ([docs](../rattle/docs/GUIDE.md#operators-need-proofs)):

> `a[i]`: `i` is in bounds.

Here, in [`examples/constructs/src/carousel.ts`](examples/constructs/src/carousel.ts):

```ts
return slides[(at + 1) % slides.length]!;
```

**The bug:** Next on the last slide shows "undefined".

**What the checker says** about [the broken one](examples/constructs/broken/carousel.ts):

```text
nextSlide reads item 1 of a list of 1. Given: [[""],0]
```

**Proved for every input. Checked on 102 cases.** The proof takes as true that numbers are whole.

### Casts

Rattle ([docs](../rattle/docs/GUIDE.md#operators-need-proofs)):

> `n as u8`: The number fits.

Here, in [`examples/constructs/src/sort-menu.ts`](examples/constructs/src/sort-menu.ts):

```ts
return text === "cheapest" ? text : "newest";
```

**The bug:** An old link says sort=popular, a cast lets it in, and the list comes up empty.

**What the checker says** about [the broken one](examples/constructs/broken/sort-menu.ts):

```text
readSort is exact, and "as Sort" is taken on trust. Narrow the value with a test instead
```

**Checked by reading the code.** `exact` refuses `as` and `!`. After a checked list read, `!` is allowed.

### NaN, `MaybeNan`

Rattle ([docs](../rattle/docs/GUIDE.md#operators-need-proofs)):

> Arithmetic on `f32` or `f64`: The result isn't NaN.

Here, in [`examples/constructs/src/quantity.ts`](examples/constructs/src/quantity.ts):

```ts
return Number.isNaN(n) || n < 0 || n > 999 ? 0 : n * cents;
```

**The bug:** An empty quantity box makes the total "$NaN".

**What the checker says** about [the broken one](examples/constructs/broken/quantity.ts):

```text
NaN * 250 in lineTotal uses NaN. Given: ["",250]
```

**Checked on 16 cases.**

### Shifts

Rattle ([docs](../rattle/docs/GUIDE.md#operators-need-proofs)):

> `a << n`, `a >> n`: `n` isn't negative and is less than the number of bits in `a`.

**Part of the tools.** `exact` checks these too, and `packages/checker/test/constructs.test.ts` covers them. They are rare in UI code, so there is no example.

### SIMD

Rattle ([docs](../rattle/docs/GUIDE.md#simd)):

> `Simd<T, N>` is a vector with `N` lanes

**Not available.** JavaScript has no vector type. WebAssembly does, and this doesn't read WebAssembly.

## Proofs

### `prove!`

Rattle ([docs](../rattle/docs/GUIDE.md#proofs)):

```rattle
prove! { left + right < 256 };
```

Here, in [`examples/constructs/src/split-bill.ts`](examples/constructs/src/split-bill.ts):

```ts
claim("nothing is lost", each * people + odd === cents);
```

**The bug:** Three people split $10.00 and pay $9.99.

**What the checker says** about [the broken one](examples/constructs/broken/split-bill.ts):

```text
"given so far" isn't true in split. Given: [1,2]
```

**Checked on 12 cases.**

### Loop invariants

Rattle ([docs](../rattle/docs/REFERENCE.md#a-loop)):

```rattle
loop-x = λ now. (now.count + above now.limit now.x-iterator ≡ above now.limit now.readings.now)
```

Here, in [`examples/constructs/src/split-bill.ts`](examples/constructs/src/split-bill.ts):

```ts
claim("given so far", given === i * each + Math.min(i, odd));
```

**The bug:** The same missing cent, found on the turn that loses it.

**What the checker says** about [the broken one](examples/constructs/broken/split-bill.ts):

```text
"given so far" isn't true in split. Given: [1,2]
```

**Checked on 12 cases.**

### Loop measures

Rattle ([docs](../rattle/docs/REFERENCE.md#a-loop)):

```rattle
loop-index-measure = λ now. length now.bytes - now.index
```

Here, in [`examples/constructs/src/pages.ts`](examples/constructs/src/pages.ts):

```ts
decreases(count - at);
```

**The bug:** A page size of 0 freezes the tab.

**What the checker says** about [the broken one](examples/constructs/broken/pages.ts):

```text
the measure in pageStarts went from 1 to 1, so nothing shows that it ends. Given: [1,0]
```

**1 of 2 promises proved for every input. Checked on 16 cases.** The proof takes as true that numbers are whole.

### Recursion that ends

Rattle ([docs](../rattle/docs/REFERENCE.md#proofs)):

```rattle
abbrev pub f-size
```

Here, in [`examples/constructs/src/replies.ts`](examples/constructs/src/replies.ts):

```ts
decreases(height(r));
```

**The bug:** Counting nested replies calls itself on the same reply for ever.

**What the checker says** about [the broken one](examples/constructs/broken/replies.ts):

```text
the measure in countReplies went from 2 to 2, so nothing shows that it ends. Given: [{"text":"","under":[{"text":"","under":[]}]}]
```

**Checked on 9,363 cases, a sample.**

### Holes, `?`

Rattle ([docs](../rattle/docs/REFERENCE.md#proofs)):

> Write `?` for a part that is missing, and the build prints what it needs.

Here, in [`examples/constructs/unfinished/initials.ts`](examples/constructs/unfinished/initials.ts):

```ts
letters: todo
```

The checker says:

```text
it isn't written yet. It gets a string and says whether that is right
```

**Part of the tools.** The report says what the missing rule gets, and it never counts as a pass.

### Axioms

Rattle ([docs](../rattle/docs/REFERENCE.md#axioms)):

```rattle
axioms = ["Prim.Axiom.lem", "Prim.Axiom.ac"]
```

Here, in [`examples/constructs/src/inbox.ts`](examples/constructs/src/inbox.ts):

```ts
assume("the server sends mail newest first"
```

**The bug:** The inbox opens an old mail, because it relied on an order that nobody wrote down.

**What the checker says** about [the broken one](examples/constructs/broken/inbox.ts):

```text
it broke "newest". Given: [[{"at":0,"unread":true},{"at":1,"unread":true}]]
```

**Checked on 351 cases.** Every report lists each `assume`, the way Rattle's verdict lists its axioms.

### Proof tactics

Rattle ([docs](../rattle/docs/GUIDE.md#proofs)):

```rattle
pub from Rattle.core.specs.Lemmas.Auto use auto as default_tactic
```

**Part of the tools.** Nobody writes a proof here. `antt-prove` turns each promise into questions for Z3, which finds the answer by itself or gives up. It covers a small part of TypeScript, and says why when it stops.

### Proof terms, checked by a small kernel

Rattle ([docs](../rattle/docs/THREAT_MODEL.md#what-is-trusted)):

> The borrow checker and proof generator are not trusted, since AnTT checks their output.

**Part of the tools.** Only for the layout of generated screens. Proofs about functions are Z3's word. `packages/prover` finds a proof that covers every order at every width. A short check with no search in it, `certificate.ts`, has to accept that proof before anything counts as proved. It works out the goals itself.

### Proofs by hand, lemmas, separation logic

Rattle ([docs](../rattle/docs/GUIDE.md#proofs)):

> Code that uses raw pointers needs [a handwritten proof](../rattle/docs/BY_HAND.md) in separation logic, which is much more work.

**Not available.** There is no proof language. When Z3 can't show something, nobody can help it along, beyond adding a `claim`.

### Starting with no proofs, dialects

Rattle ([docs](../rattle/docs/REFERENCE.md#starting-with-no-proofs)):

```rattle
#![dialect(Rust)]
```

**Part of the tools.** Any TypeScript file is fine as it is. A file with no promises isn't checked, and `antt strip` turns a file with promises back into plain TypeScript.

## Concurrency

### Every order of events

Rattle ([docs](../rattle/docs/THREAT_MODEL.md#what-a-verified-build-guarantees)):

> for any input and any thread schedule

Here, in [`examples/shop/src/search.ts`](examples/shop/src/search.ts):

```ts
case "arrived": return m.from === s.query ?
```

**The bug:** The slow reply again. It takes a reply that arrives after two more letters were typed.

**What the checker says** about [the broken one](examples/shop/broken/search.ts):

```text
the result breaks "fresh", which every Search must keep. Given: [{"query":"","view":{"kind":"loading"}},{"kind":"arrived","from":"a","results":[]}]
```

**Proved for every input. Checked on 9,983 cases, a sample.** Every run of up to five events from the starting state, not every run.

### `Send` and `Sync`

Rattle ([docs](../rattle/docs/REFERENCE.md#other-rules)):

> A future is `Send` or `Sync` if its arguments are, and all that it holds across an `await`.

Here, in [`examples/constructs/src/to-worker.ts`](examples/constructs/src/to-worker.ts):

```ts
job: Sendable<Job>
```

**The bug:** A job with a callback in it crashes on its way to a worker.

**What the checker says** about [the broken one](examples/constructs/broken/to-worker.ts):

```text
Argument of type 'Job' is not assignable to parameter of type '{ readonly rows: readonly string[]; readonly search: string; readonly onDone: never; }'
```

**Checked by TypeScript.**

### Lock levels, no deadlock

Rattle ([docs](../rattle/docs/GUIDE.md#threads)):

```rattle
Mutex<T, Leveled>
```

**Not available.** A page runs one piece of code at a time and has no locks to take in the wrong order. Web Locks can deadlock, and this doesn't look at them.

### Atomics, ghost algebras

Rattle ([docs](../rattle/docs/REFERENCE.md#contracts)):

```rattle
std::algebra
```

**Not available.** They reason about threads that share memory. Only a page with `SharedArrayBuffer` does that.

## Down to the machine

### Foreign functions

Rattle ([docs](../rattle/docs/GUIDE.md#what-is-missing)):

> takes its contract as an axiom, and no theorem covers the resulting executable

Here, in [`examples/constructs/src/order-reply.ts`](examples/constructs/src/order-reply.ts):

```ts
guard<OrderReply>("isOrderReply", isOrderReply);
```

**The bug:** The server sends a null price, and the order shows $0.00.

**What the checker says** about [the broken one](examples/constructs/broken/order-reply.ts):

```text
it lets in a value whose cents is null. Given: {"id":"","cents":0,"note":""}
```

**Checked on 60 cases.** A frontend's foreign code is its server. `guard` checks the test at the border instead of trusting it.

### `unsafe`

Rattle ([docs](../rattle/docs/REFERENCE.md#other-rules)):

> `unsafe` marks where the borrow checker isn't enough and safety is shown in the logic

Here, in [`examples/shop/src/Checkout.tsx`](examples/shop/src/Checkout.tsx):

```ts
<Button part="pay" background="primary"
```

**The bug:** A raw style paints Pay in a color that isn't in the theme.

**What the checker says** about [the broken one](examples/shop/broken/Checkout.tsx):

```text
style goes around the design tokens, so the contract can't vouch for this element
```

**Checked by reading the code.** Components made of token parts may not use `style`, `className` or `dangerouslySetInnerHTML`.

### A panic aborts

Rattle ([docs](../rattle/docs/REFERENCE.md#a-panic-aborts)):

> Nothing unwinds, no destructor runs, and the process dies by `SIGILL`.

**Not available.** JavaScript unwinds, and `finally`, `using` and error boundaries run. `total` and `throwsOnlyIf` say when that can happen.

### Running out of stack or heap

Rattle ([docs](../rattle/docs/REFERENCE.md#contracts)):

> No contract rules out running out of stack.

**Not available.** Rattle can't rule out running out of stack either.

### Inline assembly, `asm fn`

Rattle ([docs](../rattle/docs/REFERENCE.md#other-rules)):

> has machine code that is proved to meet its contract

**Not available.** A page can't hold any.

### Proofs down to machine code

Rattle ([docs](../rattle/docs/../../README.md#overview)):

> each backend has to prove that it preserves the original program's semantics

**Not available.** The browser and its JavaScript engine turn the code into machine code, and neither is verified. Every claim here stops at the source text. This is the largest gap between Rattle and AnTTScript.
