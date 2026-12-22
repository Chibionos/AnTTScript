# What AnTTScript finds, and how often it is wrong

This page is written in two steps. The rules below were committed first, before anyone looked at the new bugs. The results are added in a later commit, and the checker isn't changed in between.

## The rule for the new set

**Projects.** Four that this work hadn't used: [ant-design](https://github.com/ant-design/ant-design), [material-ui](https://github.com/mui/material-ui), [react-spectrum](https://github.com/adobe/react-spectrum) and [tldraw](https://github.com/tldraw/tldraw).

**Bugs.** In each, the ten newest commits on the main branch, on December 22, 2026, whose first line has "fix", "fixes" or "fixed" and which change a component's code or styles under `packages/`, `src/` or `components/`. Tests, stories, docs, demos, build files, type-only files and translations don't count. Merge commits are left out. Every one of the 40 is counted, spelling fixes and all.

**Caught with nothing written.** `antt rules` runs on the project's own files as they were just before the fix. It counts only when a finding is about that bug, and the fix makes it go away.

**Caught by a promise.** Someone writes a small copy with the same mistake. It counts when the checker breaks a promise on the copy and keeps it once fixed, and when the promise says what the code is for. A promise that you would write only after meeting the bug doesn't count.

**False alarms.** `antt rules` runs on each project as it is on that day. All findings are read by hand, or an evenly spaced 50 when there are more. A finding is **right** when the code can do what the finding says, **harmless** when it can and nobody would notice, and **wrong** when it can't.

**Next to other tools.** ESLint runs on the same files before and after each fix, with the recommended rules of `eslint-plugin-react-hooks`, `eslint-plugin-react` and `eslint-plugin-jsx-a11y`.
