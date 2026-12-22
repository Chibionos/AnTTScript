# uphold

Write down what a Python function is for, beside the function. `uphold` then tries to break it.

```python
from uphold import ensures, requires

@requires(lambda cents, people: cents >= 0 and people > 0)
@ensures(
    adds_up=lambda result, cents: sum(result) == cents,
    fair=lambda result: max(result) - min(result) <= 1,
)
def split_bill(cents: int, people: int) -> list[int]:
    return [cents // people] * people
```

```text
$ uphold check examples/broken/split_bill.py
BROKEN       split_bill  (examples/broken/split_bill.py:7)
  "adds_up": it returned [0, 0]
    given split_bill(1, 2)
```

The decorators hand back the same function, so your code runs as fast as before. It needs Python 3.12 and nothing else. It isn't on PyPI:

```sh
git clone --filter=blob:none --sparse https://github.com/Chibionos/AnTTScript
cd AnTTScript && git sparse-checkout set languages
pip install -e "languages/python[prove]"
uphold check languages/python/examples/kept
```

**Does it work?** Promises written by an agent that wasn't told about any bug caught [17 of 40 real bugs](bugs/README.md) in packages like click, attrs and idna. 9 of its 397 promises were wrong or out of date.

## Where you see it

| Where | How |
| --- | --- |
| pytest | `uphold = ["src/shop"]` under `[tool.pytest.ini_options]`. Each function's promises are one test |
| mypy, and an editor that shows mypy | `plugins = ["uphold.in_mypy"]` under `[tool.mypy]`. A broken promise is an error on its line |
| GitHub, and anything that reads SARIF | `uphold check src --sarif report.sarif` |
| Your own test | `assert all(f.ok for f in check_modules("shop"))`, from `uphold.testing` |

mypy says its plugin interface can change between releases. pyright has none, so with pyright use pytest.

## What you can promise

[The skill's page](../shared/skill/languages/python.md) has every promise on one screen, for you or your agent. [Each example](examples/kept) shows one of them, and [its twin](examples/broken) has the bug it catches.

Code you don't want to touch, or that has no types, gets its promises from a file of its own, with `about(...)` and `@law`. That's how the 40 bugs were scored.

With nothing written, functions with a promise already owe a few things: they don't trip over an `IndexError` or the like, change an argument, or read a generator twice, and they finish.

## What the words mean

| It says | True | Not claimed |
| --- | --- | --- |
| `checked … every small one` | Every combination of a list of small values for each type, and up to 500 larger ones | Other inputs |
| `checked … a sample` | The first 5,000 combinations, and up to 500 larger ones | The rest |
| `proved` | CrossHair and Z3 went through every path and found no break | That their model of Python is right. No small kernel checks the proof again, as Rattle's does |
| `NOT CHECKED` | It couldn't be tried, and why | A pass |

`uphold prove` reaches small functions over whole numbers, text and lists. Loops usually stop it, and it never calls anything with floats proved. The tests give the prover eight false promises with rare exceptions, and it may not call one proved.

`uphold strength` changes the code a little at a time and shows which changes no promise notices. For `withdraw` in the examples, it showed that nothing said the money has to add up.

## Watch out

- **It runs your code**, on odd input, as pytest and the mypy plugin do too. Files, the network and other processes are blocked while it does, for code written in Python. A C extension can get around that, so don't point it at code you don't trust.
- **A weak promise passes weak code.** Measure it with `strength`.
- `--all` also checks typed functions that promise nothing. Most of what it says is about helpers called in ways nobody calls them.
- Already using Hypothesis? Keep it. It finds the same breaks from the same promises. This adds the words, the honest results and the report.

## Working on it

```sh
pip install -e ".[prove]" pytest mypy ruff
pytest && mypy src tests && ruff check .
```

A new promise needs an example, its broken twin, and a test. Never let something that wasn't tried read as a pass.
