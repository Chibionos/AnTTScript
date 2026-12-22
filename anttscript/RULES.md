<!-- Written by guide/rules.ts after it ran every example. Edit packages/checker/src/rules.ts instead. -->
# Rules nobody has to write

19 rules that browsers, React or the ARIA standard already set. They need no promises and no changes to your code:

```sh
npx antt rules src
```

They read the code and don't run it. So a finding is a likely bug, not a certain one, and no finding doesn't mean no bug. [How often they are right](EVIDENCE.md) was counted on real projects.

Some of them are in ESLint plugins too, and the table says which. If you use that plugin already, turn the rule off here.

To set one finding aside, write why on the line above it. The report lists every one:

```tsx
// antt-ignore drag-by-touch: the stylesheet sets touch-action
```

To turn a rule off, say why in `antt.config.json`:

```json
{ "off": { "button-has-type": "ESLint checks this" } }
```

| Rule | The bug when it's broken | Also in |
| --- | --- | --- |
| [cancel-only-cancelable](#cancel-only-cancelable) | The page scrolls anyway, and the console fills with errors. |  |
| [passive-handler](#passive-handler) | Dragging something also scrolls the page behind it. |  |
| [listener-removed](#listener-removed) | A closed panel still reacts to keys, once more for each time it was opened. |  |
| [drag-by-touch](#drag-by-touch) | On a phone, dragging a slider stops after the first move. |  |
| [radio-has-name](#radio-has-name) | Arrow keys don't move between the choices, and two can be on at once. |  |
| [button-has-type](#button-has-type) | "Show password" sends the form. | eslint-plugin-react, `button-has-type` |
| [id-used-once](#id-used-once) | Clicking a label focuses the wrong thing. |  |
| [role-has-state](#role-has-state) | A screen reader says "switch", and never whether it is on. | eslint-plugin-jsx-a11y, `role-has-required-aria-props` |
| [disabled-is-announced](#disabled-is-announced) | A greyed-out choice is read out as one you can pick. |  |
| [enter-while-composing](#enter-while-composing) | In Japanese or Chinese, picking a word sends the half-written message. |  |
| [first-render-matches](#first-render-matches) | The page flickers or loses its state as it loads. | eslint-plugin-react-hooks 6, `purity`, for the clock and random numbers |
| [updater-is-pure](#updater-is-pure) | One key press is reported twice. |  |
| [effect-cleans-up](#effect-cleans-up) | The page gets slower each time a panel is opened. | @eslint-react, `web-api/no-leaked-*` |
| [effect-can-run-again](#effect-can-run-again) | An animation plays again when a tab is shown again. |  |
| [late-reply](#late-reply) | The answer to an old search replaces the new one. |  |
| [input-not-changed](#input-not-changed) | Sorting one table reorders another. | eslint-plugin-react-hooks 6 and newer, `immutability` |
| [zero-is-shown](#zero-is-shown) | An empty list shows a lone 0. | eslint-plugin-react, `jsx-no-leaked-render` |
| [zero-is-a-value](#zero-is-a-value) | Setting a delay or a gap to 0 gives the default instead. |  |
| [css-variable-exists](#css-variable-exists) | Dark mode shows light text on a light button. |  |

## cancel-only-cancelable

Code calls `preventDefault` on a touch move only after asking whether it is `cancelable`. ([source](https://developer.mozilla.org/en-US/docs/Web/API/Event/cancelable))

**The bug:** The page scrolls anyway, and the console fills with errors.

```tsx
/** Keeps the page still while a sheet is dragged. */
export function holdPage(sheet: HTMLElement): () => void {
  const hold = (e: TouchEvent) => { e.preventDefault(); };
  sheet.addEventListener("touchmove", hold, { passive: false });
  return () => sheet.removeEventListener("touchmove", hold);
}
```

What the checker says:

```text
line 3: a touch move that is already scrolling the page can't be stopped. Ask event.cancelable first
```

Fixed:

```tsx
/** Keeps the page still while a sheet is dragged. */
export function holdPage(sheet: HTMLElement): () => void {
  const hold = (e: TouchEvent) => { if (e.cancelable) e.preventDefault(); };
  sheet.addEventListener("touchmove", hold, { passive: false });
  return () => sheet.removeEventListener("touchmove", hold);
}
```

## passive-handler

React's `onTouchStart`, `onTouchMove` and `onWheel` don't call `preventDefault`, since React listens in a way that ignores it. ([source](https://github.com/facebook/react/issues/19651))

**The bug:** Dragging something also scrolls the page behind it.

```tsx
export function Zoom({ onZoom }: { onZoom: (by: number) => void }) {
  return <div onWheel={e => { e.preventDefault(); onZoom(e.deltaY); }}>Map</div>;
}
```

What the checker says:

```text
line 2: preventDefault does nothing in onWheel. Add the listener in an effect, with { passive: false }
```

Fixed:

```tsx
import { useEffect, useRef } from "react";

export function Zoom({ onZoom }: { onZoom: (by: number) => void }) {
  const map = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = map.current!, zoom = (e: WheelEvent) => { e.preventDefault(); onZoom(e.deltaY); };
    el.addEventListener("wheel", zoom, { passive: false });
    return () => el.removeEventListener("wheel", zoom);
  }, [onZoom]);
  return <div ref={map}>Map</div>;
}
```

## listener-removed

`removeEventListener` gets the same function and the same `capture` that `addEventListener` got. ([source](https://developer.mozilla.org/en-US/docs/Web/API/EventTarget/removeEventListener))

**The bug:** A closed panel still reacts to keys, once more for each time it was opened.

```tsx
import { useEffect } from "react";

export function Panel({ close }: { close: () => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") close(); };
    document.addEventListener("keydown", onKey, true);
    return () => document.removeEventListener("keydown", onKey);
  }, [close]);
  return <p>Press Escape to close</p>;
}
```

What the checker says:

```text
line 7: it was added with capture true and is removed with false, so it stays
```

Fixed:

```tsx
import { useEffect } from "react";

export function Panel({ close }: { close: () => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") close(); };
    document.addEventListener("keydown", onKey, true);
    return () => document.removeEventListener("keydown", onKey, true);
  }, [close]);
  return <p>Press Escape to close</p>;
}
```

## drag-by-touch

Something that captures the pointer to drag also sets `touch-action`. ([source](https://developer.mozilla.org/en-US/docs/Web/CSS/touch-action))

**The bug:** On a phone, dragging a slider stops after the first move.

```tsx
import { useState } from "react";

export function Slider() {
  const [x, setX] = useState(0);
  return (
    <span
      onPointerDown={e => e.currentTarget.setPointerCapture(e.pointerId)}
      onPointerMove={e => { if (e.currentTarget.hasPointerCapture(e.pointerId)) setX(e.clientX); }}
    >{x}</span>
  );
}
```

What the checker says:

```text
line 7: nothing sets touch-action for it, so a touch browser takes the drag as scrolling
```

Fixed:

```tsx
import { useState } from "react";

export function Slider() {
  const [x, setX] = useState(0);
  return (
    <span style={{ touchAction: "none" }}
      onPointerDown={e => e.currentTarget.setPointerCapture(e.pointerId)}
      onPointerMove={e => { if (e.currentTarget.hasPointerCapture(e.pointerId)) setX(e.clientX); }}
    >{x}</span>
  );
}
```

## radio-has-name

A radio button has a `name`. ([source](https://html.spec.whatwg.org/multipage/input.html#radio-button-state-(type=radio)))

**The bug:** Arrow keys don't move between the choices, and two can be on at once.

```tsx
import { useId } from "react";

export function Sizes({ value, onPick }: { value: string; onPick: (size: string) => void }) {
  const group = useId();
  return <fieldset data-group={group}>{["S", "M", "L"].map(s => (
    <label key={s}><input type="radio" checked={s === value} onChange={() => onPick(s)} />{s}</label>
  ))}</fieldset>;
}
```

What the checker says:

```text
line 6: this radio button has no name, so the browser doesn't know which others it belongs with
```

Fixed:

```tsx
import { useId } from "react";

export function Sizes({ value, onPick }: { value: string; onPick: (size: string) => void }) {
  const group = useId();
  return <fieldset data-group={group}>{["S", "M", "L"].map(s => (
    <label key={s}><input type="radio" name={group} checked={s === value} onChange={() => onPick(s)} />{s}</label>
  ))}</fieldset>;
}
```

## button-has-type

A plain `<button>` with a click handler says its `type`. ([source](https://html.spec.whatwg.org/multipage/form-elements.html#attr-button-type))

**The bug:** "Show password" sends the form.

```tsx
import { useState } from "react";

export function Password() {
  const [seen, setSeen] = useState(false);
  return <form action="/sign-in">
    <input name="password" type={seen ? "text" : "password"} />
    <button onClick={() => setSeen(!seen)}>Show password</button>
    <button>Sign in</button>
  </form>;
}
```

What the checker says:

```text
line 7: a button with no type sends the form it is in
```

Fixed:

```tsx
import { useState } from "react";

export function Password() {
  const [seen, setSeen] = useState(false);
  return <form action="/sign-in">
    <input name="password" type={seen ? "text" : "password"} />
    <button type="button" onClick={() => setSeen(!seen)}>Show password</button>
    <button>Sign in</button>
  </form>;
}
```

## id-used-once

One id goes to one element. ([source](https://html.spec.whatwg.org/multipage/dom.html#the-id-attribute))

**The bug:** Clicking a label focuses the wrong thing.

```tsx
import { useId } from "react";

export function Amount() {
  const id = useId();
  return <div>
    <label htmlFor={id}>Amount</label>
    <input id={id} />
    <output id={id} htmlFor={id}>0</output>
  </div>;
}
```

What the checker says:

```text
line 8: id is already the id of the element on line 7
```

Fixed:

```tsx
import { useId } from "react";

export function Amount() {
  const id = useId();
  return <div>
    <label htmlFor={id}>Amount</label>
    <input id={id} />
    <output htmlFor={id}>0</output>
  </div>;
}
```

## role-has-state

An element with a role such as `slider` or `switch` has the state that role needs. ([source](https://www.w3.org/TR/wai-aria-1.2/#requiredState))

**The bug:** A screen reader says "switch", and never whether it is on.

```tsx
export function Toggle({ on, flip }: { on: boolean; flip: () => void }) {
  return <button type="button" role="switch" onClick={flip}>Dark mode</button>;
}
```

What the checker says:

```text
line 2: role "switch" needs aria-checked
```

Fixed:

```tsx
export function Toggle({ on, flip }: { on: boolean; flip: () => void }) {
  return <button type="button" role="switch" aria-checked={on} onClick={flip}>Dark mode</button>;
}
```

## disabled-is-announced

A control marked `data-disabled` is also `disabled` or `aria-disabled`. ([source](https://www.w3.org/TR/wai-aria-1.2/#aria-disabled))

**The bug:** A greyed-out choice is read out as one you can pick.

```tsx
export function Choice({ name, off, pick }: { name: string; off: boolean; pick: () => void }) {
  return <div role="option" data-disabled={off} onClick={() => { if (!off) pick(); }}>{name}</div>;
}
```

What the checker says:

```text
line 2: it looks disabled, and a screen reader isn't told
```

Fixed:

```tsx
export function Choice({ name, off, pick }: { name: string; off: boolean; pick: () => void }) {
  return <div role="option" data-disabled={off} aria-disabled={off} onClick={() => { if (!off) pick(); }}>{name}</div>;
}
```

## enter-while-composing

A text box that acts on Enter first asks whether the person is still composing a word. ([source](https://developer.mozilla.org/en-US/docs/Web/API/KeyboardEvent/isComposing))

**The bug:** In Japanese or Chinese, picking a word sends the half-written message.

```tsx
import { useState } from "react";

export function Message({ send }: { send: (text: string) => void }) {
  const [text, setText] = useState("");
  return <textarea value={text} onChange={e => setText(e.target.value)} onKeyDown={e => {
    if (e.key === "Enter") { send(text); setText(""); }
  }} />;
}
```

What the checker says:

```text
line 5: Enter also picks a word in Japanese, Chinese or Korean. Ask event.nativeEvent.isComposing first
```

Fixed:

```tsx
import { useState } from "react";

export function Message({ send }: { send: (text: string) => void }) {
  const [text, setText] = useState("");
  return <textarea value={text} onChange={e => setText(e.target.value)} onKeyDown={e => {
    if (e.key === "Enter" && !e.nativeEvent.isComposing) { send(text); setText(""); }
  }} />;
}
```

## first-render-matches

The first render reads nothing that differs between the server and the browser. ([source](https://react.dev/reference/react-dom/client/hydrateRoot#handling-different-client-and-server-content)) It is on only in projects where a server draws the first page.

**The bug:** The page flickers or loses its state as it loads.

```tsx
/** Next.js and others draw this on a server first. */
export function Hint() {
  const key = typeof window !== "undefined" && navigator.platform.startsWith("Mac") ? "⌘" : "Ctrl";
  return <kbd>{key} K</kbd>;
}
```

What the checker says:

```text
line 3: the first render reads navigator.platform.startsWith, and a server gives another answer. Read it in an effect
```

Fixed:

```tsx
import { useEffect, useState } from "react";

/** Next.js and others draw this on a server first. */
export function Hint() {
  const [key, setKey] = useState("Ctrl");
  useEffect(() => { if (navigator.platform.startsWith("Mac")) setKey("⌘"); }, []);
  return <kbd>{key} K</kbd>;
}
```

## updater-is-pure

A function given to a state setter calls no `on…` handler, since React may run it twice. ([source](https://react.dev/reference/react/useState#my-initializer-or-updater-function-runs-twice))

**The bug:** One key press is reported twice.

```tsx
import { useState } from "react";

export function Stepper({ onCount }: { onCount: (n: number) => void }) {
  const [n, setN] = useState(0);
  return <button type="button" onClick={() => setN(n => { onCount(n + 1); return n + 1; })}>{n}</button>;
}
```

What the checker says:

```text
line 5: setN may run this function twice, and then onCount is called twice. Call it outside
```

Fixed:

```tsx
import { useState } from "react";

export function Stepper({ onCount }: { onCount: (n: number) => void }) {
  const [n, setN] = useState(0);
  return <button type="button" onClick={() => { setN(n + 1); onCount(n + 1); }}>{n}</button>;
}
```

## effect-cleans-up

An effect that adds a listener, an interval or an observer also takes it away. ([source](https://react.dev/reference/react/useEffect#my-effect-runs-twice-when-the-component-mounts))

**The bug:** The page gets slower each time a panel is opened.

```tsx
import { useEffect, useState } from "react";

export function Clock() {
  const [now, setNow] = useState("");
  useEffect(() => {
    const tick = setInterval(() => setNow(new Date().toLocaleTimeString()), 1000);
    void tick;
  }, []);
  return <time>{now}</time>;
}
```

What the checker says:

```text
line 6: this interval keeps running after the component is gone
```

Fixed:

```tsx
import { useEffect, useState } from "react";

export function Clock() {
  const [now, setNow] = useState("");
  useEffect(() => {
    const tick = setInterval(() => setNow(new Date().toLocaleTimeString()), 1000);
    return () => clearInterval(tick);
  }, []);
  return <time>{now}</time>;
}
```

## effect-can-run-again

An effect that flips a "first time" flag puts it back when it ends. ([source](https://react.dev/reference/react/StrictMode#fixing-bugs-found-by-re-running-effects-in-development))

**The bug:** An animation plays again when a tab is shown again.

```tsx
import { useEffect, useRef } from "react";

/** Saves each change, but not the value it starts with. */
export function useSaved(value: string, save: (value: string) => void): void {
  const isFirst = useRef(true);
  useEffect(() => { if (!isFirst.current) save(value); }, [value, save]);
  useEffect(() => { isFirst.current = false; }, []);
}
```

What the checker says:

```text
line 7: isFirst stays false after the effect ends, so a second start isn't treated as a first
```

Fixed:

```tsx
import { useEffect, useRef } from "react";

/** Saves each change, but not the value it starts with. */
export function useSaved(value: string, save: (value: string) => void): void {
  const isFirst = useRef(true);
  useEffect(() => { if (!isFirst.current) save(value); }, [value, save]);
  useEffect(() => { isFirst.current = false; return () => { isFirst.current = true; }; }, []);
}
```

## late-reply

An effect that waits for a reply checks that the reply is still wanted. ([source](https://react.dev/reference/react/useEffect#fetching-data-with-effects))

**The bug:** The answer to an old search replaces the new one.

```tsx
import { useEffect, useState } from "react";

export function Results({ query, search }: { query: string; search: (q: string) => Promise<string[]> }) {
  const [found, setFound] = useState<string[]>([]);
  useEffect(() => {
    void search(query).then(r => setFound(r));
  }, [query, search]);
  return <ul>{found.map(f => <li key={f}>{f}</li>)}</ul>;
}
```

What the checker says:

```text
line 6: if query, search changed while this waited, an old answer lands on the new page
```

Fixed:

```tsx
import { useEffect, useState } from "react";

export function Results({ query, search }: { query: string; search: (q: string) => Promise<string[]> }) {
  const [found, setFound] = useState<string[]>([]);
  useEffect(() => {
    let ignore = false;
    void search(query).then(r => { if (!ignore) setFound(r); });
    return () => { ignore = true; };
  }, [query, search]);
  return <ul>{found.map(f => <li key={f}>{f}</li>)}</ul>;
}
```

## input-not-changed

A component doesn't sort, reverse or push to a list from its props or state. ([source](https://react.dev/learn/keeping-components-pure))

**The bug:** Sorting one table reorders another.

```tsx
export function Scores({ scores }: { scores: number[] }) {
  return <ol>{scores.sort((a, b) => b - a).map((s, i) => <li key={i}>{s}</li>)}</ol>;
}
```

What the checker says:

```text
line 2: sort changes scores itself, which others share. Copy it first
```

Fixed:

```tsx
export function Scores({ scores }: { scores: number[] }) {
  return <ol>{scores.toSorted((a, b) => b - a).map((s, i) => <li key={i}>{s}</li>)}</ol>;
}
```

## zero-is-shown

`list.length && …` in markup is a comparison instead. ([source](https://react.dev/learn/conditional-rendering#logical-and-operator-))

**The bug:** An empty list shows a lone 0.

```tsx
export function Inbox({ mail }: { mail: readonly string[] }) {
  return <section>{mail.length && <p>You have mail</p>}</section>;
}
```

What the checker says:

```text
line 2: when mail.length is 0, the page shows "0". Write mail.length > 0
```

Fixed:

```tsx
export function Inbox({ mail }: { mail: readonly string[] }) {
  return <section>{mail.length > 0 && <p>You have mail</p>}</section>;
}
```

## zero-is-a-value

A number prop falls back with `??`, not `||`. ([source](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Operators/Nullish_coalescing))

**The bug:** Setting a delay or a gap to 0 gives the default instead.

```tsx
export function Toast({ text, seconds }: { text: string; seconds?: number }) {
  return <p style={{ animationDuration: `${seconds || 5}s` }}>{text}</p>;
}
```

What the checker says:

```text
line 2: when seconds is 0, this gives 5. Write ?? instead of ||
```

Fixed:

```tsx
export function Toast({ text, seconds }: { text: string; seconds?: number }) {
  return <p style={{ animationDuration: `${seconds ?? 5}s` }}>{text}</p>;
}
```

## css-variable-exists

A CSS variable used without a fallback is set somewhere in the project. ([source](https://developer.mozilla.org/en-US/docs/Web/CSS/var))

**The bug:** Dark mode shows light text on a light button.

```css
:root { --button: #1f3fd6; --on-button: #ffffff; }
.button { background: var(--button); color: var(--on-buton); }
```

What the checker says:

```text
line 2: nothing sets --on-buton, so this has no value
```

Fixed:

```css
:root { --button: #1f3fd6; --on-button: #ffffff; }
.button { background: var(--button); color: var(--on-button); }
```
