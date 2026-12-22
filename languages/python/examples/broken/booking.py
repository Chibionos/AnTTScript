"""`keeps`: what every value of a class keeps, however it was made or changed."""

from dataclasses import dataclass

from uphold import ensures, keeps


@keeps(ends_after_it_starts=lambda b: b.start < b.end)
@dataclass(frozen=True)
class Booking:
    start: int
    end: int


@ensures(inside_both=lambda result, a, b: result is None or (result.start in range(a.start, a.end) and result.start in range(b.start, b.end)))
def overlap(a: Booking, b: Booking) -> Booking | None:
    start, end = max(a.start, b.start), min(a.end, b.end)
    return Booking(start, end) if start <= end else None
