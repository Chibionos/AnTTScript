<!-- Written by examples/fresh-bugs/build.ts after it ran every copy. Edit bugs.ts instead. -->
# Forty bugs from projects it hadn't seen

The checker was finished first, and these were picked and read afterwards, by [the rule that was written down before that](../../EVIDENCE.md). A promise about what the code is for finds 9 of the 40 in a small copy, and passes once it's fixed.

We still read each fix before writing its promise. So this shows what a promise can find, not what someone would have written in time.

| | Fixes |
| --- | --- |
| Caught by a promise about what the code is for | 9 |
| Such a promise exists, but the checker never tried the value that shows the bug | 3 |
| You'd likely write that promise only after meeting the bug, or after deciding the behavior | 12 |
| Only a real browser shows it | 6 |
| A fact about the world or another product | 3 |
| Spread over several components | 2 |
| TypeScript's own job | 2 |
| Words, comments or a new warning | 3 |

## The caught ones

| The bug | The promise | What the checker says about the copy |
| --- | --- | --- |
| Switching a tag group to many choices broke the choice already made ([before](before/TagGroup.tsx), [after](after/TagGroup.tsx)) | It reports only real tags. | picksRealTags. After red, many, blue: it had called onChange("red"), onChange(["r","e","d","blue"]) |
| A table column with data index 0 forgot its sorting ([before](before/column-key.ts), [after](after/column-key.ts)) | A column is known by its data. | it is false for this case. Given: [0] |
| A form field pointed screen readers at help that wasn't there ([before](before/FormItem.tsx), [after](after/FormItem.tsx)) | Held with nothing written: what ARIA names is on the page. | every label, description and highlight that ARIA names is on the page. After goesWrong: aria-describedby names "Email_help", and nothing on the page has that id |
| The number 0 as content wasn't shown ([before](before/zero-content.ts), [after](after/zero-content.ts)) | A number that's given is shown. | it broke "numbersAreShown". Given: [0] |
| A color offset of 0 was ignored ([before](before/tonal-offset.ts), [after](after/tonal-offset.ts)) | What is given is used. | it broke "whatIsGivenIsUsed". Given: [{"dark":0},1] |
| A width came out as "900undefined" ([before](before/max-width.ts), [after](after/max-width.ts)) | The result is a CSS length. | it broke "isALength". Given: [0,{}] |
| A color with decimals became an invalid hex code ([before](before/hex-color.ts), [after](after/hex-color.ts)) | The result is a color. | it broke "isAColor". Given: [-1,0,0] |
| Changing the day changed the hour when the clocks changed ([before](before/date-cycle.ts), [after](after/date-cycle.ts)) | The next day keeps the time of day. | it broke "sameTimeOfDay". Given: [{"day":1,"hour":1,"offset":1}] |
| Closing a dialog that started open lost the keyboard focus ([before](before/DialogTrigger.tsx), [after](after/DialogTrigger.tsx)) | Held with nothing written: the focus is never lost to the page. | the focus is never lost to the page itself. After close: "Close" had the focus, and now nothing does. Someone using a keyboard starts again at the top |

## Found since

The checker now also tries text with `$&` in it, an emoji, and tenths. With those it finds 3 more. We added them after seeing these bugs, so they don't count above.

- A thousands separator with a dollar sign garbled the number ([before](before/separator.ts), [after](after/separator.ts)): it is false for this case. Given: ["$&"]
- A slider with a decimal step lost its last mark ([before](before/slider-marks.ts), [after](after/slider-marks.ts)): it broke "noneIsMissing". Given: [0.3,1,0.1]
- An avatar showed half an emoji ([before](before/avatar-letter.ts), [after](after/avatar-letter.ts)): it broke "aWholeCharacter". Given: ["👍🏽 ok"]

## All 40

| Project | Fix | The bug | Caught? | Why |
| --- | --- | --- | --- | --- |
| ant-design | [36c34aba6](https://github.com/ant-design/ant-design/commit/36c34aba6), 2026-12-21 | A styling callback didn't get the size taken from the form | Not counted | It takes a promise about that one callback. |
| ant-design | [702b5c972](https://github.com/ant-design/ant-design/commit/702b5c972), 2026-12-21 | A styling callback didn't get the size taken from the form, in another component | Not counted | The same. |
| ant-design | [91577df9e](https://github.com/ant-design/ant-design/commit/91577df9e), 2026-12-18 | A thousands separator with a dollar sign garbled the number | No | "Groups are joined by the separator" would find it. The checker's text didn't hold `$&`. |
| ant-design | [696df7810](https://github.com/ant-design/ant-design/commit/696df7810), 2026-12-17 | Switching a tag group to many choices broke the choice already made | **Caught** | It reports only real tags. |
| ant-design | [5144ba27b](https://github.com/ant-design/ant-design/commit/5144ba27b), 2026-12-17 | A table column with data index 0 forgot its sorting | **Caught** | A column is known by its data. |
| ant-design | [42147f67e](https://github.com/ant-design/ant-design/commit/42147f67e), 2026-12-17 | Custom icons vanished in filled steps | No | It's about which style wins. |
| ant-design | [2e65ea2e2](https://github.com/ant-design/ant-design/commit/2e65ea2e2), 2026-12-16 | A public type lacked a name | No | It's a type. |
| ant-design | [134f2baae](https://github.com/ant-design/ant-design/commit/134f2baae), 2026-12-16 | A public type lacked a name, in another component | No | It's a type. |
| ant-design | [0e88f9e73](https://github.com/ant-design/ant-design/commit/0e88f9e73), 2026-12-15 | A form field pointed screen readers at help that wasn't there | **Caught** | Held with nothing written: what ARIA names is on the page. |
| ant-design | [ec259859a](https://github.com/ant-design/ant-design/commit/ec259859a), 2026-12-15 | The number 0 as content wasn't shown | **Caught** | A number that's given is shown. |
| material-ui | [a013f5c2d](https://github.com/mui/material-ui/commit/a013f5c2d), 2026-12-22 | A slider with a decimal step lost its last mark | No | "The last mark fits" would find it. The checker tried only whole numbers. |
| material-ui | [5b3c6e43c](https://github.com/mui/material-ui/commit/5b3c6e43c), 2026-12-17 | Colors written with spaces were read wrong | Not counted | It takes knowing that CSS has a second way to write colors. |
| material-ui | [24ae15b80](https://github.com/mui/material-ui/commit/24ae15b80), 2026-12-15 | Font sizes ignored the theme's unit for screen widths | Not counted | The unit was forgotten, so a promise about it would have been too. |
| material-ui | [bc26ca729](https://github.com/mui/material-ui/commit/bc26ca729), 2026-12-15 | A color offset of 0 was ignored | **Caught** | What is given is used. |
| material-ui | [b5e026637](https://github.com/mui/material-ui/commit/b5e026637), 2026-12-12 | A width came out as "900undefined" | **Caught** | The result is a CSS length. |
| material-ui | [e011c9d0f](https://github.com/mui/material-ui/commit/e011c9d0f), 2026-12-08 | An avatar showed half an emoji | No | "It shows a whole character" would find it. The checker's text held no emoji. |
| material-ui | [d2099719c](https://github.com/mui/material-ui/commit/d2099719c), 2026-12-07 | A slider crashed on an event that can't be copied | No | It depends on which events a browser sends. |
| material-ui | [e354ee279](https://github.com/mui/material-ui/commit/e354ee279), 2026-11-30 | A drawer from the top stopped lists from scrolling | No | It depends on styles and scrolling. |
| material-ui | [96b28c5a6](https://github.com/mui/material-ui/commit/96b28c5a6), 2026-11-27 | A comment described contrast wrongly | No | It's a comment. |
| material-ui | [a4f20c264](https://github.com/mui/material-ui/commit/a4f20c264), 2026-11-24 | A color with decimals became an invalid hex code | **Caught** | The result is a color. |
| react-spectrum | [0f9117764](https://github.com/adobe/react-spectrum/commit/0f9117764), 2026-12-22 | Some Persian leap years were wrong | No | It takes the table of real leap years. |
| react-spectrum | [8681744bb](https://github.com/adobe/react-spectrum/commit/8681744bb), 2026-12-20 | The weekend in the UAE was out of date | No | The country changed it. |
| react-spectrum | [f9685b969](https://github.com/adobe/react-spectrum/commit/f9685b969), 2026-12-18 | Tab changed the choices in a list with many choices | Not counted | With one choice Tab is meant to pick, so what it should do here had to be decided. |
| react-spectrum | [70a6e8fd8](https://github.com/adobe/react-spectrum/commit/70a6e8fd8), 2026-12-17 | Enter on a radio button picked it instead of sending the form | Not counted | It takes knowing what browsers do. |
| react-spectrum | [88a86cedf](https://github.com/adobe/react-spectrum/commit/88a86cedf), 2026-12-17 | Changing the day changed the hour when the clocks changed | **Caught** | The next day keeps the time of day. |
| react-spectrum | [5980d3fb0](https://github.com/adobe/react-spectrum/commit/5980d3fb0), 2026-12-17 | Several scrolling and position mistakes | No | They're about layout. |
| react-spectrum | [5ed47f479](https://github.com/adobe/react-spectrum/commit/5ed47f479), 2026-12-16 | Custom popups lost what their parents passed down | No | Several components have to know about each other. |
| react-spectrum | [a61889620](https://github.com/adobe/react-spectrum/commit/a61889620), 2026-12-16 | Choosing a month in a popup ended the date range early | No | A calendar and a popup from elsewhere are involved. |
| react-spectrum | [f4bf2f793](https://github.com/adobe/react-spectrum/commit/f4bf2f793), 2026-12-16 | Closing a dialog that started open lost the keyboard focus | **Caught** | Held with nothing written: the focus is never lost to the page. |
| react-spectrum | [f3feb2dd0](https://github.com/adobe/react-spectrum/commit/f3feb2dd0), 2026-12-16 | Unsupported elements in a list gave no warning | No | It adds a warning. |
| tldraw | [7d3429e64](https://github.com/tldraw/tldraw/commit/7d3429e64), 2026-12-11 | An editor's own pages weren't on the allowed list | No | It takes knowing the other product's addresses. |
| tldraw | [ddf91f822](https://github.com/tldraw/tldraw/commit/ddf91f822), 2026-12-11 | The last edits were lost when the tab closed | No | It depends on the events a closing page gets. |
| tldraw | [24daab794](https://github.com/tldraw/tldraw/commit/24daab794), 2026-12-10 | Some buttons were out of line | No | It's about how it looks. |
| tldraw | [e23e2705f](https://github.com/tldraw/tldraw/commit/e23e2705f), 2026-12-09 | Holding a shortcut key canceled a drag | Not counted | It takes thinking of a held key. |
| tldraw | [3fd8ed357](https://github.com/tldraw/tldraw/commit/3fd8ed357), 2026-12-09 | Shapes drawn from right to left came out mirrored | Not counted | Whether to mirror them had to be decided. |
| tldraw | [6f63b5d0d](https://github.com/tldraw/tldraw/commit/6f63b5d0d), 2026-12-09 | Relative paths in diagrams were read wrong | Not counted | It takes knowing both ways to write a path. |
| tldraw | [0fadf15ab](https://github.com/tldraw/tldraw/commit/0fadf15ab), 2026-12-09 | Look-alike addresses passed as trusted ones | Not counted | The checker would need to be told such an address. |
| tldraw | [ebd7c4a78](https://github.com/tldraw/tldraw/commit/ebd7c4a78), 2026-12-09 | Spaces around an arrow's label were kept | Not counted | Whether to trim them had to be decided. |
| tldraw | [1b84acb92](https://github.com/tldraw/tldraw/commit/1b84acb92), 2026-12-09 | Addresses in stylesheets with brackets or escapes were cut | Not counted | It takes knowing how CSS escapes text. |
| tldraw | [40e2fedd4](https://github.com/tldraw/tldraw/commit/40e2fedd4), 2026-12-09 | A comment that wasn't needed | No | It's a comment. |

None of these projects had a part in this, and none of their code is copied here.
