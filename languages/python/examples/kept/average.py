"""Nothing to write: an `Iterable` may be a generator, which can be read only once."""

from collections.abc import Iterable

from uphold import ensures


@ensures(in_range=lambda result, xs: result is None or min(xs) <= result <= max(xs))
def average(xs: Iterable[int]) -> float | None:
    total = count = 0
    for x in xs:
        total, count = total + x, count + 1
    return total / count if count else None
