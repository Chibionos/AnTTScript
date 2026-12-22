"""Nothing to write: an `Iterable` may be a generator, which can be read only once."""

from collections.abc import Iterable

from uphold import ensures


@ensures(in_range=lambda result, xs: result is None or min(xs) <= result <= max(xs))
def average(xs: Iterable[int]) -> float | None:
    if not (count := sum(1 for _ in xs)):
        return None
    return sum(xs) / count
