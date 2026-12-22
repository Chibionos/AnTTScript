// Writes the design tokens as CSS variables. Run: npm run tokens
import { writeFileSync } from "node:fs";
import { themes } from "../../screen/src/tokens.ts";
const vars = t => Object.entries(t).map(([k, v]) => `  --antt-${k}: ${v};`).join("\n");
writeFileSync(new URL("../src/antt.css", import.meta.url), `/* Generated from packages/screen/src/tokens.ts. Don't edit. */
:root {
${vars(themes.light)}
  --antt-radius-none: 0px; --antt-radius-sm: 6px; --antt-radius-md: 12px; --antt-radius-lg: 20px;
}
:root[data-theme="dark"] {
${vars(themes.dark)}
}
body { background: var(--antt-surface); color: var(--antt-text); }
`);
