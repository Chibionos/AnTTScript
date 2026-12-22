"""`changes` and `after`: what a function changes on purpose, before against after."""

from dataclasses import dataclass

from uphold import changes, ensures


@dataclass
class Row:
    name: str
    ticked: bool


@changes("rows")
@ensures(
    all_or_none=lambda after: len({r.ticked for r in after.rows}) <= 1,
    only_ticks=lambda rows, after: [r.name for r in rows] == [r.name for r in after.rows],
)
def tick_all(rows: list[Row]) -> None:
    tick = not all(r.ticked for r in rows)
    for r in rows:
        r.ticked = tick
