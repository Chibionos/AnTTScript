# Do promises find real bugs?

On 40 fixes from eight popular Python packages, an AI agent that wasn't told about them wrote promises that **caught 17**. The strictest type checkers and linters pointed at 2. The rules were [written down and pushed first](../../shared/scoring.md), and the checker was frozen while it ran.

| Of the 40 fixes | |
| --- | --- |
| Caught, without knowing the bug | **17** |
| Found by a promise written after reading the fix | 14 |
| Missed: a race, a memory leak, and code that couldn't run here | 3 |
| The fault was never in a release | 3 |
| No fault a user sees: two tidy-ups and a slow import | 3 |

So 34 were real faults in released code, and half were caught blind. All of it ran on the packages as published, not on small copies.

## False alarms

The agent wrote 397 promises. 70 broke on the release that has the fix. A second agent, told to doubt the promises, ran each case:

| Of the 70 | |
| --- | --- |
| The promise was wrong | 3 |
| It leaned on something private, or on behavior changed on purpose | 6 |
| People could differ | 3 |
| Looks like a real bug that is still there | 58, from 50 causes |

Nobody who maintains these packages has confirmed any of the 58, and about 20 are small. Seven were fixed in later releases that we also had. They aren't listed here, because the maintainers should hear first.

## What other tools did

| Tool | On the same releases |
| --- | --- |
| mypy, pyright and ruff at their strictest | Pointed at 2 of the 40 (27 and 30), among thousands of other reports. pyright didn't finish on pycparser |
| Hypothesis, given the same promises | The same 104 breaks out of 104. **So the promises do the work, not our search** |
| CrossHair, given the same promises | 379 list their own inputs, so a solver has nothing to add. Of the other 18 it proved 8, and claimed 4 breaks that aren't real. `uphold prove` now runs such a case again before it reports it |
| `uphold` with nothing written | None of the 40. On the 55 functions it could try, 11 slips, mostly helpers called in ways nobody calls them |

## What to doubt

- One agent wrote each set, once. Another run would find other things.
- The agent saw which functions to look at, mixed with others picked at random. A team would have to choose.
- For five older releases, the first agent also had a newer release in its folder. We threw those five away and had them written again by agents who didn't.
- A catch was checked by taking only that fix out of the newer release and seeing the promise break. For 5 of the 17 the code had moved too far for that, and we read both versions instead.
- The agent is good at this kind of code. All eight packages work on values. Rule 3 leaves out packages about networks and files.

## All 40

| | Package | Fix | Releases | | The promise |
| --- | --- | --- | --- | --- | --- |
| 1 | packaging | [fix: free-threaded wheel tags when a generic ABI comes first](https://github.com/pypa/packaging/commit/cf2cdf099) | 26.3 → 26.4 | Knowing the bug | Any order of the ABI names gives the same answer. |
| 2 | packaging | [fix: defer formatting parse exception messages](https://github.com/pypa/packaging/commit/f91ea7931) | 26.3 → 26.4 | Never released | The fault came in after 26.3 and left before 26.4. |
| 3 | packaging | [fix: load 26.3 pickles of pylock and direct_url dataclasses](https://github.com/pypa/packaging/commit/f1c57155f) | 26.3 → 26.4 | Never released | The fault came in after 26.3 and left before 26.4. |
| 4 | packaging | [fix(requirements): parse === followed by a spaced specifier](https://github.com/pypa/packaging/commit/5a7d3386d) | 26.3 → 26.4 | Knowing the bug | A blank inside a version list changes nothing. |
| 5 | packaging | [fix(markers): raise InvalidMarker for deeply nested markers](https://github.com/pypa/packaging/commit/4d7875f85) | 26.3 → 26.4 | Knowing the bug | A marker is read or refused, however deep it nests. |
| 6 | idna | [Fix IncrementalEncoder upfront length bound and state mutation on error](https://github.com/kjd/idna/commit/8010970a0) | 3.20 → 3.21 | **Caught** | A name that was refused can be left out: what follows is encoded as if it had never come. |
| 7 | idna | [Fix CONTEXTJ violations being masked as generic IDNAError](https://github.com/kjd/idna/commit/9067b803a) | 3.18 → 3.19 | **Caught** | A joiner in the wrong place raises the error the docs name for it. |
| 8 | idna | [Extend ruff lint config and apply auto-fixes](https://github.com/kjd/idna/commit/78dfa437f) | 3.15 → 3.16 | No fault to catch | A tidy-up after a linter. |
| 9 | idna | [Expand ruff lint set and apply surfaced fixes](https://github.com/kjd/idna/commit/9d86ba644) | 3.15 → 3.16 | No fault to catch | A tidy-up after a linter. |
| 10 | idna | [Fix import time regression by lazy-loading joining_types](https://github.com/kjd/idna/commit/67ac5ac2f) | 3.11 → 3.12 | No fault to catch | Importing the package got slower. Nothing it returns changed. |
| 11 | pycparser | [Fix crashes in generator with empty case bodies](https://github.com/eliben/pycparser/commit/aa32af5fb) | 3.11 → 3.12 | Knowing the bug | A case with no statements can be printed. |
| 12 | pycparser | [Fix generation for atomic members w/o declarators](https://github.com/eliben/pycparser/commit/712ba101f) | 3.11 → 3.12 | **Caught** | A struct that is printed and read again is the same struct. |
| 13 | pycparser | [Fix parser for declarator-less members](https://github.com/eliben/pycparser/commit/6a4459247) | 3.11 → 3.12 | Knowing the bug | Any type may stand alone as a member of a struct. |
| 14 | pycparser | [Fix shared type declarations in switch cases](https://github.com/eliben/pycparser/commit/2eb56d2ff) | 3.11 → 3.12 | Knowing the bug | A type defined inside a `case` is printed once. |
| 15 | pycparser | [Fix how attributes affect C generation for shared structs](https://github.com/eliben/pycparser/commit/356e6501f) | 3.11 → 3.12 | Never released | It is about attributes, which 3.11 could not read yet. |
| 16 | pygments | [IRC formatter: fix infinite loop on a colorscheme without a root token](https://github.com/pygments/pygments/commit/f4805ee4f) | 2.21.0 → 2.21.1 | **Caught** | The formatter finishes with any color scheme. |
| 17 | pygments | [TNT: fix infinite loop on malformed input without a trailing newline](https://github.com/pygments/pygments/commit/4095143fc) | 2.21.0 → 2.21.1 | **Caught** | The lexer finishes, with or without a last line break. |
| 18 | pygments | [Fix the hex code of ansiyellow](https://github.com/pygments/pygments/commit/a33b28f4d) | 2.21.0 → 2.21.1 | **Caught** | Yellow looks yellow. |
| 19 | pygments | [Batch: recognize variable expansions inside a token and fix exponential backtracking on caret escapes](https://github.com/pygments/pygments/commit/27d26cae6) | 2.21.0 → 2.21.1 | Knowing the bug | Four more escapes take about four more steps. |
| 20 | pygments | [PHP: fix quadratic running time on unterminated heredocs](https://github.com/pygments/pygments/commit/2f7fdef4c) | 2.21.0 → 2.21.1 | Knowing the bug | Twice the text takes about twice as long. |
| 21 | click | [Fix `show_envvar` output for a sequence or an empty `envvar`](https://github.com/pallets/click/commit/c53d3732b) | 8.5.0 → 8.5.1 | **Caught** | The hint names each environment variable as you would type it. |
| 22 | click | [Fix short help abbreviation](https://github.com/pallets/click/commit/f67c2bb6c) | 8.5.0 → 8.5.1 | Knowing the bug | A text that fits is not cut. |
| 23 | click | [Fix race condition on `KeyboardInterrupt` arriving in `Command.main()`](https://github.com/pallets/click/commit/fc518e412) | 8.5.0 → 8.5.1 | Missed | It takes a second Ctrl-C at one exact moment. Nothing here tries that. |
| 24 | click | [Fix `copy`, `deepcopy` and `pickle` of `Sentinel` members](https://github.com/pallets/click/commit/f58ca3e81) | 8.5.0 → 8.5.1 | **Caught** | A pickled sentinel comes back as the same one. |
| 25 | click | [Validate style() color arguments, fix explicit black color argument](https://github.com/pallets/click/commit/07c909f23) | 8.4.2 → 8.5.0 | **Caught** | Color 0 is a color like any other. |
| 26 | attrs | [Fix validators.disabled() to save/restore state on nesting](https://github.com/python-attrs/attrs/commit/af9c51091) | 25.4.0 → 26.1.0 | **Caught** | Leaving `disabled()` puts back what was set before. |
| 27 | attrs | [Fix message passing in frozen errors](https://github.com/python-attrs/attrs/commit/ce89f5d11) | 25.4.0 → 26.1.0 | **Caught** | The error says what went wrong. |
| 28 | attrs | [Fix slotted reference cycles on 3.14](https://github.com/python-attrs/attrs/commit/000c56347) | 25.3.0 → 25.4.0 | Missed | A class stayed in memory because of a cycle. No promise looks at memory. |
| 29 | attrs | [Fixes issue #1427](https://github.com/python-attrs/attrs/commit/937b1e232) | 25.3.0 → 25.4.0 | **Caught** | `__attrs_pre_init__` gets the values that `__init__` got. |
| 30 | attrs | [Make Converter a kind of adapter, fix converters.pipe](https://github.com/python-attrs/attrs/commit/6fda0a4e0) | 24.1.0 → 24.2.0 | **Caught** | A pipe hands the instance and the field on to each converter. |
| 31 | pyjwt | [fix: normalize recursive JWT payload errors](https://github.com/jpadilla/pyjwt/commit/5fde08a6c) | 2.14.0 → 2.15.0 | **Caught** | A payload that is no JSON object raises the documented error. |
| 32 | pyjwt | [fix: return a parsed PyJWKSet from the JWK Set cache](https://github.com/jpadilla/pyjwt/commit/384c94506) | 2.14.0 → 2.15.0 | Knowing the bug | What you put in the cache comes back out. |
| 33 | pyjwt | [fix: raise PyJWTError (not TypeError) for non-numeric exp/nbf/iat claims](https://github.com/jpadilla/pyjwt/commit/793a30279) | 2.14.0 → 2.15.0 | **Caught** | A date that is no number raises one of the library's own errors. |
| 34 | pyjwt | [fix: reject inconsistent OKP private keys](https://github.com/jpadilla/pyjwt/commit/3cd9ceec3) | 2.14.0 → 2.15.0 | Missed | It needs a package that was not installed, so the code never ran. |
| 35 | pyjwt | [fix: reject public JWK container HMAC keys](https://github.com/jpadilla/pyjwt/commit/801cd1285) | 2.13.0 → 2.14.0 | Knowing the bug | A set of public keys is never taken as a secret. |
| 36 | tomlkit | [fix: support out-of-order table header after dotted keys](https://github.com/python-poetry/tomlkit/commit/f91f20ca9) | 0.15.2 → 0.15.3 | Knowing the bug | It reads what Python's own TOML reader reads. |
| 37 | tomlkit | [fix: implement __deepcopy__ on Container and Table to avoid RecursionError](https://github.com/python-poetry/tomlkit/commit/1c551e5d2) | 0.15.2 → 0.15.3 | Knowing the bug | The deepest key it allows can be followed by another key. |
| 38 | tomlkit | [Fix array-of-tables slice assignment serialization](https://github.com/python-poetry/tomlkit/commit/d41d23710) | 0.15.2 → 0.15.3 | **Caught** | After you replace part of a list of tables, the file says so too. |
| 39 | tomlkit | [Fix out-of-order super-table ordering when separated by AoT](https://github.com/python-poetry/tomlkit/commit/29c31d2d0) | 0.15.2 → 0.15.3 | Knowing the bug | A document comes back as it was written. |
| 40 | tomlkit | [fix: preserve siblings when updating out-of-order tables](https://github.com/python-poetry/tomlkit/commit/55d07680c) | 0.15.2 → 0.15.3 | **Caught** | Changing one key of a split table keeps the others. |

The promises written after reading a fix are in [`known/`](known), and the list is in [`fixes.json`](fixes.json). To run one:

```sh
pip install --no-deps --target old click==8.5.0
PYTHONPATH=old uphold check bugs/known/click_8_5_0.py
```
