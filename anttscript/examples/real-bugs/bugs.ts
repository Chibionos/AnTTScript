// Forty real fixes, picked by a rule and not by hand. The rule is in build.ts.
export type Kind =
  | "caught"  // a promise about what the code is for finds it, and a small copy here shows so
  | "rule"    // a promise finds it, but you'd likely write that promise only after meeting the bug
  | "browser" // only a real browser's drawing, focus or touch handling shows it
  | "parts"   // it's spread over several parts, or over time, and no small function holds it
  | "types"   // TypeScript's own job
  | "words";  // a spelling fix
export interface Bug { readonly repo: "excalidraw" | "mantine" | "react-select" | "primitives"; readonly commit: string; readonly date: string; readonly what: string; readonly kind: Kind; readonly why: string; readonly example?: string }

export const repos = {
  excalidraw: "https://github.com/excalidraw/excalidraw", mantine: "https://github.com/mantinedev/mantine",
  "react-select": "https://github.com/JedWatson/react-select", primitives: "https://github.com/radix-ui/primitives",
} as const;

const b = (repo: Bug["repo"], commit: string, date: string, what: string, kind: Kind, why: string, example?: string): Bug => ({ repo, commit, date, what, kind, why, ...(example && { example }) });
export const bugs: readonly Bug[] = [
  b("excalidraw", "c2afe49b0", "2026-12-22", "The lasso had a notch where it started", "browser", "It's about how a drawn line looks."),
  b("excalidraw", "06201eeeb", "2026-12-15", "Deleting a frame with other shapes left the frame's contents", "rule", "The rule for what goes with a frame was itself being decided."),
  b("excalidraw", "a97628b79", "2026-12-14", "Switching a line back to its earlier type didn't count as a change", "caught", "Every change gives a higher version.", "line-type"),
  b("excalidraw", "df5d5cb9b", "2026-12-14", "Moving an arrow up the stack dropped deleted shapes from the scene", "caught", "Reordering loses nothing.", "arrow-order"),
  b("excalidraw", "0452298df", "2026-12-14", "A click counted as a drag, even when the pointer hadn't moved", "caught", "A press that didn't move is a click.", "click-or-drag"),
  b("excalidraw", "a0351b808", "2026-12-12", "The size panel left out shapes whose group wasn't selected", "caught", "Every selected shape is in a row.", "shape-stats"),
  b("excalidraw", "64c8fe015", "2026-12-11", "Other people's cursors moved unevenly", "parts", "It's a new way to send and replay moves, not one broken rule."),
  b("excalidraw", "fc0468688", "2026-12-11", "Read-only links and button colors in dark mode", "browser", "It's about focus and color. One part was a color name that didn't exist, which typed color names refuse."),
  b("excalidraw", "02fbf77de", "2026-12-09", "Arrow labels couldn't be clicked where they were drawn", "parts", "The label's place was worked out differently in several files."),
  b("excalidraw", "cf895ebf5", "2026-12-09", "Tapping a link did nothing on a touch screen", "browser", "It depends on which touch events arrive, and where."),
  b("mantine", "79c9c23ca", "2026-12-14", "A radio button's dot was off center when zoomed", "browser", "The browser rounds to whole pixels when it draws."),
  b("mantine", "47d54620c", "2026-12-14", "A switch's dot was off center when zoomed", "browser", "The browser rounds to whole pixels when it draws."),
  b("mantine", "17bb934e0", "2026-12-10", "Arrow keys didn't move between chips", "rule", "\"All of them share a name\" finds it, if you know that browsers need that."),
  b("mantine", "e85b0f258", "2026-12-10", "A prop's type refused undefined", "types", "It's a type."),
  b("mantine", "a7d09ffb3", "2026-12-10", "Several props' types refused undefined", "types", "They're types."),
  b("mantine", "aaadc8910", "2026-12-09", "A screen reader heard the old highlight when a list opened again", "caught", "A closed list has nothing highlighted.", "combobox"),
  b("mantine", "5f35aa93f", "2026-12-09", "Pasting a date the way the field shows it failed", "caught", "What the field shows can be pasted back.", "paste-date"),
  b("mantine", "25527d232", "2026-12-08", "Hiding the thumbnails lost the keyboard focus", "browser", "The browser moves focus when an element goes away."),
  b("mantine", "8d24627ec", "2026-12-08", "Style tags were written as raw HTML", "parts", "It changes how React is asked to write them. The commit names no wrong result."),
  b("mantine", "9b91bd01d", "2026-12-08", "Long month names wrapped onto two lines", "browser", "It takes the real font and the real names. The Chromium layout check is made for this, and hasn't been tried on it."),
  b("react-select", "bf0c8615f", "2025-07-11", "The server and an Apple device drew different first pages", "caught", "The first render reads nothing from the browser.", "first-render"),
  b("react-select", "111efad17", "2024-11-09", "Types didn't fit React 19", "types", "They're types."),
  b("react-select", "781284a97", "2024-10-26", "It tried to stop touch moves that can't be stopped", "rule", "\"Only stop what can be stopped\" finds it, if you know that browser rule."),
  b("react-select", "dd740cedb", "2024-09-19", "Backspace with nothing selected reported removing undefined", "caught", "What was removed was there. TypeScript finds it too, with noUncheckedIndexedAccess, which strict leaves off.", "backspace"),
  b("react-select", "224a8f0d0", "2023-10-02", "A disabled select wasn't marked as disabled", "rule", "It takes a promise about that one attribute."),
  b("react-select", "f6315cd5f", "2023-10-01", "It tried to stop scrolling that can't be stopped", "rule", "\"Only stop what can be stopped\" finds it, if you know that browser rule."),
  b("react-select", "851ed2b8b", "2022-11-01", "A menu that starts open didn't start on the chosen option", "caught", "An open menu starts on the chosen option.", "open-menu"),
  b("react-select", "3899446a2", "2022-06-29", "Spelling", "words", "It's in comments."),
  b("react-select", "1f140e423", "2022-05-07", "A menu in a scrolling panel opened past the panel's edge", "caught", "If it says the menu fits, all of it shows.", "menu-place"),
  b("react-select", "940a50b1a", "2022-01-13", "Imports needed a TypeScript setting", "types", "It's how modules are imported."),
  b("primitives", "be6a61012", "2026-12-17", "An opening animation played again after being hidden", "parts", "It depends on when React runs its effects again."),
  b("primitives", "fdf19656c", "2026-12-17", "A form field named \"children\" broke the hiding of the page behind a dialog", "browser", "Browsers let a field's name hide a form's own properties."),
  b("primitives", "9d7454c69", "2026-12-17", "Dialogs inside dialogs were hidden from screen readers", "parts", "Several components have to know about each other."),
  b("primitives", "3c6720f26", "2026-12-16", "A popup stayed at an anchor that was gone", "parts", "Two components and React's timing are involved."),
  b("primitives", "c04086e2b", "2026-12-16", "Dragging a slider by touch stopped after one move", "browser", "The browser takes the drag as scrolling."),
  b("primitives", "aec970155", "2026-12-13", "A slider reported one key press twice", "caught", "Working out the next value calls nothing.", "slider-commit"),
  b("primitives", "f9b229df9", "2026-12-11", "A portal made the first page differ from the server's", "parts", "It depends on when React attaches to the server's page."),
  b("primitives", "926426d35", "2026-12-10", "Two slider thumbs exactly the smallest gap apart were refused", "caught", "Exactly the gap is enough.", "slider-gap"),
  b("primitives", "d53b00cb6", "2026-12-10", "Spelling", "words", "It's in comments and one private name."),
  b("primitives", "e6d30467f", "2026-12-09", "The show-password button had the same id as its box", "caught", "Each id is used once.", "show-password"),
];
