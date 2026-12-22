// Forty more real fixes, picked by the rule in EVIDENCE.md, from projects that
// weren't used while the checker was made.
export type Kind =
  | "caught"  // a promise about what the code is for finds it, and a small copy here shows so
  | "values"  // the same, but the checker never tried the value that shows it
  | "rule"    // you'd likely write that promise only after meeting the bug, or after deciding the behavior
  | "facts"   // a fact about the world, or about another product
  | "browser" // only a real browser's drawing, layout or events show it
  | "parts"   // it's spread over several components
  | "types"   // TypeScript's own job
  | "words";  // words, comments or a new warning
export type Repo = "ant-design" | "material-ui" | "react-spectrum" | "tldraw";
export interface Bug { readonly repo: Repo; readonly commit: string; readonly date: string; readonly what: string; readonly kind: Kind; readonly why: string; readonly example?: string;
  /** A copy that is found only since the checker learned to try such a value. It doesn't count. */
  readonly later?: string }
export const repos: Record<Repo, string> = { "ant-design": "https://github.com/ant-design/ant-design", "material-ui": "https://github.com/mui/material-ui", "react-spectrum": "https://github.com/adobe/react-spectrum", tldraw: "https://github.com/tldraw/tldraw" };

const b = (repo: Repo, commit: string, date: string, what: string, kind: Kind, why: string, example?: string): Bug => ({ repo, commit, date, what, kind, why, ...(example && (kind === "values" ? { later: example } : { example })) });
export const bugs: readonly Bug[] = [
  b("ant-design", "36c34aba6", "2026-12-21", "A styling callback didn't get the size taken from the form", "rule", "It takes a promise about that one callback."),
  b("ant-design", "702b5c972", "2026-12-21", "A styling callback didn't get the size taken from the form, in another component", "rule", "The same."),
  b("ant-design", "91577df9e", "2026-12-18", "A thousands separator with a dollar sign garbled the number", "values", "\"Groups are joined by the separator\" would find it. The checker's text didn't hold `$&`.", "separator"),
  b("ant-design", "696df7810", "2026-12-17", "Switching a tag group to many choices broke the choice already made", "caught", "It reports only real tags.", "TagGroup"),
  b("ant-design", "5144ba27b", "2026-12-17", "A table column with data index 0 forgot its sorting", "caught", "A column is known by its data.", "column-key"),
  b("ant-design", "42147f67e", "2026-12-17", "Custom icons vanished in filled steps", "browser", "It's about which style wins."),
  b("ant-design", "2e65ea2e2", "2026-12-16", "A public type lacked a name", "types", "It's a type."),
  b("ant-design", "134f2baae", "2026-12-16", "A public type lacked a name, in another component", "types", "It's a type."),
  b("ant-design", "0e88f9e73", "2026-12-15", "A form field pointed screen readers at help that wasn't there", "caught", "Held with nothing written: what ARIA names is on the page.", "FormItem"),
  b("ant-design", "ec259859a", "2026-12-15", "The number 0 as content wasn't shown", "caught", "A number that's given is shown.", "zero-content"),
  b("material-ui", "a013f5c2d", "2026-12-22", "A slider with a decimal step lost its last mark", "values", "\"The last mark fits\" would find it. The checker tried only whole numbers.", "slider-marks"),
  b("material-ui", "5b3c6e43c", "2026-12-17", "Colors written with spaces were read wrong", "rule", "It takes knowing that CSS has a second way to write colors."),
  b("material-ui", "24ae15b80", "2026-12-15", "Font sizes ignored the theme's unit for screen widths", "rule", "The unit was forgotten, so a promise about it would have been too."),
  b("material-ui", "bc26ca729", "2026-12-15", "A color offset of 0 was ignored", "caught", "What is given is used.", "tonal-offset"),
  b("material-ui", "b5e026637", "2026-12-12", "A width came out as \"900undefined\"", "caught", "The result is a CSS length.", "max-width"),
  b("material-ui", "e011c9d0f", "2026-12-08", "An avatar showed half an emoji", "values", "\"It shows a whole character\" would find it. The checker's text held no emoji.", "avatar-letter"),
  b("material-ui", "d2099719c", "2026-12-07", "A slider crashed on an event that can't be copied", "browser", "It depends on which events a browser sends."),
  b("material-ui", "e354ee279", "2026-11-30", "A drawer from the top stopped lists from scrolling", "browser", "It depends on styles and scrolling."),
  b("material-ui", "96b28c5a6", "2026-11-27", "A comment described contrast wrongly", "words", "It's a comment."),
  b("material-ui", "a4f20c264", "2026-11-24", "A color with decimals became an invalid hex code", "caught", "The result is a color.", "hex-color"),
  b("react-spectrum", "0f9117764", "2026-12-22", "Some Persian leap years were wrong", "facts", "It takes the table of real leap years."),
  b("react-spectrum", "8681744bb", "2026-12-20", "The weekend in the UAE was out of date", "facts", "The country changed it."),
  b("react-spectrum", "f9685b969", "2026-12-18", "Tab changed the choices in a list with many choices", "rule", "With one choice Tab is meant to pick, so what it should do here had to be decided."),
  b("react-spectrum", "70a6e8fd8", "2026-12-17", "Enter on a radio button picked it instead of sending the form", "rule", "It takes knowing what browsers do."),
  b("react-spectrum", "88a86cedf", "2026-12-17", "Changing the day changed the hour when the clocks changed", "caught", "The next day keeps the time of day.", "date-cycle"),
  b("react-spectrum", "5980d3fb0", "2026-12-17", "Several scrolling and position mistakes", "browser", "They're about layout."),
  b("react-spectrum", "5ed47f479", "2026-12-16", "Custom popups lost what their parents passed down", "parts", "Several components have to know about each other."),
  b("react-spectrum", "a61889620", "2026-12-16", "Choosing a month in a popup ended the date range early", "parts", "A calendar and a popup from elsewhere are involved."),
  b("react-spectrum", "f4bf2f793", "2026-12-16", "Closing a dialog that started open lost the keyboard focus", "caught", "Held with nothing written: the focus is never lost to the page.", "DialogTrigger"),
  b("react-spectrum", "f3feb2dd0", "2026-12-16", "Unsupported elements in a list gave no warning", "words", "It adds a warning."),
  b("tldraw", "7d3429e64", "2026-12-11", "An editor's own pages weren't on the allowed list", "facts", "It takes knowing the other product's addresses."),
  b("tldraw", "ddf91f822", "2026-12-11", "The last edits were lost when the tab closed", "browser", "It depends on the events a closing page gets."),
  b("tldraw", "24daab794", "2026-12-10", "Some buttons were out of line", "browser", "It's about how it looks."),
  b("tldraw", "e23e2705f", "2026-12-09", "Holding a shortcut key canceled a drag", "rule", "It takes thinking of a held key."),
  b("tldraw", "3fd8ed357", "2026-12-09", "Shapes drawn from right to left came out mirrored", "rule", "Whether to mirror them had to be decided."),
  b("tldraw", "6f63b5d0d", "2026-12-09", "Relative paths in diagrams were read wrong", "rule", "It takes knowing both ways to write a path."),
  b("tldraw", "0fadf15ab", "2026-12-09", "Look-alike addresses passed as trusted ones", "rule", "The checker would need to be told such an address."),
  b("tldraw", "ebd7c4a78", "2026-12-09", "Spaces around an arrow's label were kept", "rule", "Whether to trim them had to be decided."),
  b("tldraw", "1b84acb92", "2026-12-09", "Addresses in stylesheets with brackets or escapes were cut", "rule", "It takes knowing how CSS escapes text."),
  b("tldraw", "40e2fedd4", "2026-12-09", "A comment that wasn't needed", "words", "It's a comment."),
];
