# How many real bugs these promises catch: 1 of 65

The promises were written and published first (commit `481d2b167`). Only then did anyone read the release notes. The rule was fixed before that: every entry after 1 July 2026 that says it fixes something, on a component the pack draws. That's 34 for Radix (1.6.2 to 1.9.1) and 31 for Base UI (1.7.0 to 1.10.0). All 16 versions were run with that commit. A bug counts as found when a promise breaks before the fix and holds after it.

| | Radix | Base UI | Both |
| --- | --- | --- | --- |
| Entries by the rule | 34 | 31 | 65 |
| Of those, a simulated page could show | 23 | 21 | 44 |
| Found | 1 | 0 | **1** |

**Found:** resetting a form didn't bring back Radix's radio group, select and switch (fixed in 1.6.2).

**Found, but outside the rule:** up to 1.9.0, Base UI's popover, tooltip and dialog could report closing twice in a row. That's gone in 1.10.0, whose notes don't call it a fix, so it doesn't count above. Plain React shows it too, for the popover and the tooltip.

**False alarms:** none we know of. Over 16 versions the pack reported 10 different things: the six above, and four about form resets in Base UI that its maintainers know of.

## What that says

- Both libraries have thousands of tests of their own, about 1,400 and 6,000, and they already hold the ordinary behaviour that these promises describe. Every one of the 65 got past those tests, and nearly all of them got past these promises too.
- What was missed sits in cases that no drawing here shows: a slider with fractional steps, a popover inside a dialog, a select that's disabled while open.
- So this pack is a smoke alarm for an update, not a replacement for a library's tests. Promises earn more on copies that nobody tests, which is what the [shadcn/ui pack](../shadcn/README.md) is for.

"Could show" is one reader's judgment from the notes: it leaves out layout, touch, animation, speed and faults of one browser.

## Radix, all 34

- 1.9.1 collapsible: size variables when the size is 0: a simulated page can't show it
- 1.9.1 popover: placed by an anchor drawn first: a simulated page can't show it
- 1.9.0 popover: invisible focus stops when not modal: missed
- 1.9.0 select: disabled while open: missed
- 1.9.0 slider: Home and End move the wrong handle: missed
- 1.9.0 slider: focus jumps when handles meet: missed
- 1.9.0 slider: rounding off the steps: missed
- 1.9.0 slider: commit reported before change: missed
- 1.9.0 slider: fractional steps between handles: missed
- 1.9.0 slider: focus after a form reset: missed
- 1.9.0 slider: pressing the track with stacked handles: a simulated page can't show it
- 1.9.0 slider: pressing something inside a handle: a simulated page can't show it
- 1.9.0 slider: touch drags stop: a simulated page can't show it
- 1.9.0 slider: commit reported while drawing: missed
- 1.9.0 slider: no commit after a cancelled touch: a simulated page can't show it
- 1.9.0 tooltip: an extra draw: a simulated page can't show it
- 1.8.2 dialog: taps behind it on iOS: a simulated page can't show it
- 1.8.2 dialog: names lost when parts have ids of their own: missed
- 1.8.2 select: React warning beside a scroll area: missed
- 1.8.2 menu: moves the focus while animating out: a simulated page can't show it
- 1.8.0 popover: aria-controls while closed: missed
- 1.8.0 select: alignment when all is disabled: a simulated page can't show it
- 1.8.0 select: a click event nobody made: missed
- 1.8.0 slider: an input event nobody made: missed
- 1.8.0 tooltip: Tab from a trigger inside a modal popover: missed
- 1.7.0 dialog: a popover inside it: missed
- 1.7.0 select: handlers called on disabled items: missed
- 1.7.0 tabs: no blur when the tab changes: missed
- 1.6.3 dialog: names point at parts that aren't there: missed
- 1.6.3 slider: no commit when handles cross: a simulated page can't show it
- 1.6.3 tooltip: content drawn twice: missed
- 1.6.3 checkbox, radio group, switch: a click event nobody made: missed
- 1.6.2 radio group, select, slider, switch: a form reset: **found**
- 1.6.2 slider: the keyboard skips a step: missed

## Base UI, all 31

- 1.10.0 dialog: a crash when the press lands on the document (mui/base-ui #6057): missed
- 1.10.0 popover: Tab after hovering stops on a hidden part (mui/base-ui #5970): missed
- 1.10.0 progress, slider: server and browser differ on formatted values (mui/base-ui #5985): missed
- 1.10.0 slider: handles after a resize (mui/base-ui #6000): a simulated page can't show it
- 1.10.0 tabs: scrolling on the first draw (mui/base-ui #6526): a simulated page can't show it
- 1.9.0 accordion: two data attributes (mui/base-ui #5705): missed
- 1.9.0 combobox: focus left on a chip (mui/base-ui #5879): missed
- 1.9.0 combobox: the first match with results that come later (mui/base-ui #5818): missed
- 1.9.0 combobox, select, slider: labels in Shadow DOM (mui/base-ui #5871): missed
- 1.9.0 menu: menus inside without a button (mui/base-ui #5645): missed
- 1.9.0 menu: listeners left behind (mui/base-ui #5764): missed
- 1.9.0 menu, popover: the focus goes round in a loop (mui/base-ui #5733): missed
- 1.9.0 menu, popover: animation between buttons (mui/base-ui #4261): a simulated page can't show it
- 1.9.0 slider: taps on a touch track (mui/base-ui #5779): a simulated page can't show it
- 1.9.0 tabs: functions as values (mui/base-ui #5886): missed
- 1.8.0 checkbox: stale and doubled ids (mui/base-ui #5457): missed
- 1.8.0 checkbox, switch: validation on leaving (mui/base-ui #5563): missed
- 1.8.0 combobox: data-readonly on the button (mui/base-ui #5418): missed
- 1.8.0 combobox: cancelling after a choice (mui/base-ui #5362): missed
- 1.8.0 combobox, select: names taken from Object.prototype (mui/base-ui #5518): missed
- 1.8.0 popover: buttons kept elsewhere (mui/base-ui #5442): missed
- 1.8.0 select: its id inside a field (mui/base-ui #5461): missed
- 1.7.0 combobox, select: highlight in Safari (mui/base-ui #5265): a simulated page can't show it
- 1.7.0 combobox, select: what a separator says (mui/base-ui #5399): missed
- 1.7.0 dialog: touch outside with no backdrop (mui/base-ui #5096): a simulated page can't show it
- 1.7.0 dialog: scroll lock beside other overlays (mui/base-ui #4665): a simulated page can't show it
- 1.7.0 menu: exit animation of a tick (mui/base-ui #5252): a simulated page can't show it
- 1.7.0 menu: closing an inner menu is reported twice (mui/base-ui #5178): missed
- 1.7.0 menu: what VoiceOver says (mui/base-ui #5342): a simulated page can't show it
- 1.7.0 progress: its own smallest and largest value (mui/base-ui #5095): missed
- 1.7.0 slider: several, not listed (mui/base-ui #5097): a simulated page can't show it
