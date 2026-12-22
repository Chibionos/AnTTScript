# anttscript

Typed promises for UI. Say what a function or a screen must always do, as ordinary TypeScript calls. In production every promise does nothing, and a bundler can drop it.

```ts
import { ensures, requires } from "anttscript";

export function remove(g: Gallery, i: number): Gallery {
  requires(0 <= i && i < g.photos.length);
  ensures<Gallery>({ cleared: r => g.selected !== i || r.selected === null });
  // ...
}
```

The promises are checked by `anttscript-checker`, which you install for development only. React is needed for `anttscript/layout`, and for nothing else.

This is an independent project. It isn't made or endorsed by Anthropic. It is licensed under the Apache License 2.0.
