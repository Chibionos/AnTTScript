# Promises for Radix and Base UI themselves

The [shadcn/ui pack](../shadcn/README.md) checks your copies. This one checks what's under them: the library, in the version your project has installed. Run it before you update the library, and again after.

```sh
cd packs && npm ci
node libraries/run.mjs radix --in <your project>
node libraries/run.mjs base-ui dialog menu --in <your project>
```

It needs nothing from your code. It takes about two minutes for a whole library, on four cores, and a few seconds to a minute for one component.

> [!WARNING]
> It runs in a simulated page. No real browser has run any of this yet, so nothing here covers looks, scrolling, touch or where a popup lands.

## What it found on the newest versions

December 2026, every order of up to two acts, and as many orders of three as fit.

| Library | Components | Kept | Broken | Not checked |
| --- | --- | --- | --- | --- |
| radix-ui 1.9.1 | 16 | 244 | 0 | 0 |
| @base-ui/react 1.10.0 | 17 | 250 | 4 | 3 |

The four are one gap: resetting a form doesn't bring a Base UI checkbox, radio group, select or switch back. Its maintainers know, and `known.json` has the links. The three not checked ask whether the page can be reached again after a popup, and there it was never out of reach.

A clean result means that these promises held, not that a library has no bugs. A promise that points at a bug nobody has reported yet is held back until it is.

## How it's made

- [`../aria/promises.mjs`](../aria/promises.mjs) has the promises. They come from the ARIA Authoring Practices and from how the web's own controls behave, and they name no library.
- `radix.jsx` and `base-ui.jsx` say how each library draws a dialog, a menu or a tab, and mark the parts: `data-antt="opener"` for what opens it, and so on.

So another library needs only its drawings. Copy one of the two, draw its components, and run it with `--pack <your file>`.
