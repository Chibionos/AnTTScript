# Python

`uphold` holds the promises. They're decorators that return the same function, so code runs as fast as before.

```python
from uphold import ensures, raises, requires

@requires(lambda cents, people: cents >= 0 and people > 0)
@ensures(
    adds_up=lambda result, cents: sum(result) == cents,
    fair=lambda result: max(result) - min(result) <= 1,
)
def split_bill(cents: int, people: int) -> list[int]: ...
```

A rule is a lambda that names what it needs: any argument **as it was at the call**, `result`, and `after`, which holds the arguments once the function is done (`after.rows`, `after.self`). A generator's result arrives as a list. Return a plain true or false, so write `all(...)` around a generator.

| Promise | Says |
| --- | --- |
| `@requires(rule)` | What every caller makes true |
| `@ensures(name=rule)` | What the function delivers |
| `@raises(ValueError, when=rule)` | The only exceptions it lets out, and only when this holds. List every kind |
| `@total` | It finishes and raises nothing |
| `@changes("rows")` | The arguments it changes on purpose |
| `@touches("clock")` | The only outside things it uses: files, network, processes, environment, clock, chance. `@touches()` is none |
| `@calls(name=lambda log: ...)` | The calls it makes through its arguments. Each has `name`, `args`, `kwargs` |
| `@cancelled(name=lambda log: ...)` | For async code, the calls it still makes after it's cancelled |
| `@keeps(name=rule)` on a class | What every value keeps, from creation on and after each public method |
| `@lawful()` on a class | `==`, `hash` and `<` obey their laws |
| `@law` on a function | It returns true for all arguments of its types |
| `decreases(n)` in a loop | A whole number that shrinks on each turn |
| `assert` in the body | True whenever the code gets here |
| `@assume("why", rule)` | Taken as true, and listed in each report |

Most promises about a library's behavior come out as laws, since they tie several functions together.

Already owed, with nothing written: no slip such as an `IndexError` or `AttributeError` that Python raises by itself (one the code raises on purpose, or that its docs name, is fine), no changed argument unless it says so, an `Iterable` may be a generator and a `Sequence` may be a tuple, and it finishes.

For code you don't want to touch, write the promises in a file of your own:

```python
from typing import Annotated
from uphold import about, law
from uphold.values import Given
import dates

about(dates.parse, text=str).raises(ValueError).ensures(whole_days=lambda result: result.hour == 0)
about(dates.Span.end).ensures(later=lambda result, self: result >= self.start)
about(dates.Span).keeps(forwards=lambda s: s.start <= s.end)

@law
def comes_back(d: Annotated[dates.Day, Given(dates.Day(1), dates.Day(29))]) -> bool:
    return dates.parse(str(d)) == d
```

Name a type for each argument that has none: `about(f, xs=list[int], n=int)`. Values come from the types, from the numbers and words in the code, and from `Given(...)`, which tries exactly what you list. Use `Given` for text in a format, since random text rarely fits one.

A case can't touch files, the network or other processes. Such code is reported as not checked, so test its plain parts, or pass a stand-in.

```sh
uphold check FILE...       # tries small cases, then a sample of larger ones
uphold check FILE --all    # also typed functions that promise nothing
uphold prove FILE          # asks CrossHair about every input as well
uphold strength FILE       # changes the code a little at a time, to see what the promises notice
uphold strength FILE --of dates:parse   # for laws, which name no function themselves
```
