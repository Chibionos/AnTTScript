# How a language version is scored

The question is whether promises find real bugs that a team's other tools let through, and how often they cry wolf. The rule below was written, committed and pushed before anyone looked at a single bug.

## Picking the bugs

1. Take the language's most downloaded packages, in order. For Python that is [hugovk's list](https://github.com/hugovk/top-pypi-packages) of December 1, 2026, the first 500.
2. Keep the ones that are pure Python and need no other package on Python 3.13.
3. Drop a package if its one-line summary has one of these words, whole or at the start of a word, since its work is outside the program and not in values: http, network, socket, dns, ssl, certif, ca, file, path, os, platform, terminal, shell, process, install, build, backport, stub, type hint, type annotation, async, lock, client, driver, plugin, hook, retry, log.
4. In each, walk the main branch from the newest commit back. A commit counts if its first line has the word "fix", "fixes" or "fixed", it isn't a merge, and it changes what the package's own code does. A script decides that: the code has to differ once comments, docstrings and type annotations are taken out. Tests, docs and tools don't count.
5. It also has to be in a release from January 1, 2024 or later. "Before" is the release just before that one, and "after" is that release, both as published on PyPI. So the checks run on the code people really installed, not on small copies.
6. Take the newest five in each package, from the first eight packages that have five. That makes 40.

## Writing the promises

The person who knows the bug shouldn't write the promise. So:

- A script lists the functions each fix changed, and adds as many others at random from the same files that no picked fix changed.
- A coding agent gets the "before" release, that mixed list and the skill. It isn't told that anything was fixed, and it can't see the "after" release, the repository or its issues.
- It writes what each function is for, and may run the checker. When a promise breaks, it decides whether the promise or the code is wrong.

Then both releases are checked with what it wrote.

| Word | Meaning |
| --- | --- |
| Caught | A promise breaks on "before", holds on "after", and it's about what was fixed |
| Caught knowing the bug | The agent missed it, and a promise written after reading the fix finds it. Counted apart |
| False alarm | A promise breaks on "after", and the code is right |
| New find | A promise breaks on "after", and the code is wrong |

## Comparing

The same releases go through the language's type checkers and linters at their strictest. A tool gets the credit when it reports something on "before" that is about the bug and is gone from "after". The same promises also go through the language's own testing and proving tools, to see whether a checker of our own is worth having.

The checker is frozen while this runs. A fault in it that comes up is written down, and fixed only after the score.

## The same rule for C#

Written and pushed on December 22, 2026, before anyone looked at a bug in a C# package. What isn't named here is as above.

1. The list is [nuget.org's own](https://www.nuget.org/packages?sortby=totalDownloads-desc), by total downloads, the first 800. It's longer because much of it is made of parts of .NET.
2. A repository counts once, with its most downloaded package, and not at all when it publishes more than ten of the 800. That leaves out .NET itself, Azure, AWS and the like. The package has to run on .NET 8 without needing any package but Microsoft's own, and have public source under git tags.
3. The same words in the first sentence of its description drop it. These do too: test, mock, assert, analyzer, generator, UI, WPF, Xamarin, SQL, database, MVC, web, compiler. A package written in F# or C++ is out.
4. Commits are picked by the same words. A script compares the C# files outside tests, samples, benchmarks and build tools, with comments and white space taken out.
5. "After" is the first stable version on nuget.org whose tag holds the commit, and "before" is the stable version just before it.
6. The newest five in each, from the first eight packages that have five.

The agent gets the "before" package and its source at that tag, without tests, change log or history. It writes promises with `About`, `AboutEvery` and `[Law]`, since the code isn't its own.

What the build can judge doesn't come into this score. The build reads source, and these are packages. The examples and the tests measure that part.
