"""Each piece of the checker, with a good and a bad case, and the ways it must not say "kept"."""

import datetime
import random
import time
from collections.abc import Callable, Iterable, Iterator, Sequence
from dataclasses import dataclass
from pathlib import Path
from typing import Annotated, Any, Literal, NamedTuple, TypedDict

import pytest

import uphold
from uphold import about, assume, ensures, keeps, law, lawful, raises, requires, todo, total, touches
from uphold.check import BROKEN, KEPT, UNCHECKED, Found, Settings, check
from uphold.report import code, sarif, text
from uphold.strength import strength
from uphold.values import Given, Hints, NoValues, values

QUICK = Settings(cases=3000, seconds=0.5, more=100)


def look(target: Any, kind: str = "function") -> Found:
    return check(next(p for p in reversed(uphold.REGISTRY) if p.target is target and p.kind == kind), QUICK)


def test_a_promise_costs_nothing_at_run_time() -> None:
    def f(x: int) -> int:
        return x

    assert requires(lambda x: x > 0)(ensures(lambda result: result)(f)) is f


# What must never read as a pass


def test_no_type_is_not_checked() -> None:
    @ensures(lambda result: True)
    def f(x):  # type: ignore[no-untyped-def]
        return x

    assert look(f).status == UNCHECKED


def test_a_requires_nobody_can_meet_is_not_checked() -> None:
    @requires(lambda x: x > 5 and x < 5)
    def f(x: int) -> int:
        return x

    found = look(f)
    assert found.status == UNCHECKED
    assert "requires" in found.why


def test_a_todo_is_not_checked() -> None:
    @ensures(later=todo)
    def f(x: int) -> int:
        return x

    assert look(f).status == UNCHECKED


def test_a_misspelled_argument_is_not_checked() -> None:
    @ensures(lambda result, y: result == y)
    def f(x: int) -> int:
        return x

    assert "'y'" in look(f).why


def test_a_forgotten_all_is_not_checked() -> None:
    @ensures(lambda result: (x > 0 for x in result))
    def f(xs: list[int]) -> list[int]:
        return xs

    assert "all(...)" in look(f).why


def test_files_are_never_touched(tmp_path: Path) -> None:
    victim = tmp_path / "keep.txt"
    victim.write_text("here")

    @ensures(lambda result: True)
    def f(x: bool) -> bool:
        victim.unlink()
        return x

    found = look(f)
    assert found.status == UNCHECKED
    assert "files" in found.why
    assert victim.exists()


def test_the_report_says_what_was_assumed_and_what_was_not_checked() -> None:
    @assume("ids are positive", lambda x: x > 0)
    @ensures(lambda result: result > 0)
    def f(x: int) -> int:
        return x

    @ensures(lambda result: True)
    def g(x):  # type: ignore[no-untyped-def]
        return x

    found = [look(f), look(g)]
    assert "taken as true: ids are positive" in text(found)
    assert "NOT CHECKED" in text(found, quiet=True)
    assert code(found) == 2
    results = sarif(found)["runs"][0]["results"]
    assert [r["properties"]["basis"] for r in results] == ["checked", "not checked"]


# What is owed without writing it


def test_a_slip_is_a_break_and_a_decision_is_not() -> None:
    @ensures(lambda result: True)
    def slip(xs: list[int]) -> int:
        return xs[0]

    @ensures(lambda result: True)
    def decision(xs: list[int]) -> int:
        if not xs:
            raise IndexError("nothing here")
        return xs[0]

    assert look(slip).broken[0].promise == "doesn't crash"
    assert look(slip).broken[0].given.endswith("slip([])")
    assert look(decision).status == KEPT


def test_a_documented_exception_is_a_decision() -> None:
    @ensures(lambda result: True)
    def f(d: dict[str, int]) -> int:
        """Raises KeyError when "a" is missing."""
        return d["a"]

    assert look(f).status == KEPT


def test_changing_an_argument_needs_saying() -> None:
    @ensures(lambda result: True)
    def quiet(xs: list[int]) -> int:
        xs.sort()
        return len(xs)

    @uphold.changes("xs")
    def said(xs: list[int]) -> int:
        xs.sort()
        return len(xs)

    @ensures(lambda after: after.xs == sorted(after.xs))
    def nothing_comes_back(xs: list[int]) -> None:
        xs.sort()

    assert look(quiet).broken[0].promise == "changes"
    assert look(said).ok
    assert look(nothing_comes_back).ok


def test_a_sequence_can_be_a_tuple() -> None:
    @ensures(lambda result: True)
    def bad(xs: Sequence[int]) -> list[int]:
        return xs + [1]  # type: ignore[operator, no-any-return]

    @ensures(lambda result: True)
    def good(xs: Sequence[int]) -> list[int]:
        return [*xs, 1]

    assert look(bad).broken[0].promise == "takes what it says"
    assert look(good).ok


def test_a_loop_that_never_ends() -> None:
    @ensures(lambda result: True)
    def f(n: int) -> int:
        while n != 0:
            n -= 2
        return n

    assert look(f).broken[0].promise == "finishes"


def test_an_iterator_argument_and_a_generator_result() -> None:
    @ensures(lambda result: all(x >= 0 for x in result))
    def f(xs: Iterator[int]) -> Iterator[int]:
        for x in xs:
            yield abs(x)

    assert look(f).ok


# Promises


def test_raises_names_the_exception_and_when() -> None:
    @raises(ValueError, when=lambda x: x < 0)
    def right(x: int) -> int:
        if x < 0:
            raise ValueError
        return x

    @raises(ValueError, when=lambda x: x < 0)
    def another_kind(x: int) -> float:
        return 1 / x

    assert look(right).ok
    assert "ZeroDivisionError" in look(another_kind).broken[0].message


def test_total_refuses_a_failed_call() -> None:
    @total
    def f(ask: Callable[[], int]) -> int:
        return ask()

    assert look(f).broken[0].promise == "total"


def test_touches_sees_clocks_and_chance_in_helpers() -> None:
    @touches()
    def f(x: int) -> float:
        return _now() + x

    @touches("chance")
    def g(x: int) -> float:
        return random.random() + x

    assert "time.time" in look(f).broken[0].message
    assert look(g).ok


def _now() -> float:
    return time.time()


def test_keeps_holds_even_after_a_call_that_fails() -> None:
    @keeps(even=lambda c: c.n % 2 == 0)
    class Pair:
        def __init__(self) -> None:
            self.n = 0

        def add(self, x: int) -> None:
            self.n += 1
            if x < 0:
                raise ValueError(x)
            self.n += 1

    assert look(Pair, "keeps").broken[0].given == "Pair().add(-1)"


def test_a_class_that_checks_itself_has_to_refuse_bad_values() -> None:
    @keeps(positive=lambda a: a.years >= 0)
    @dataclass
    class Age:
        years: int

        def __post_init__(self) -> None:
            if self.years < -1:
                raise ValueError

    assert look(Age, "keeps").broken[0].given == "Age(-1)"


def test_lawful_wants_a_real_order() -> None:
    @lawful()
    @dataclass(frozen=True)
    class Card:
        rank: int
        suit: int

        def __lt__(self, other: "Card") -> bool:
            return self.rank < other.rank or self.suit < other.suit

    assert {b.promise for b in look(Card, "lawful").broken} == {"order"}


def test_a_law_takes_dates() -> None:
    @law
    def comes_back(d: datetime.date) -> bool:
        return datetime.date.fromisoformat(d.isoformat()) == d

    @law
    def tomorrow_is_later(d: datetime.date) -> bool:
        return d + datetime.timedelta(days=1) > d

    assert look(comes_back, "law").ok
    assert "9999" in look(tomorrow_is_later, "law").broken[0].given


def test_about_code_of_someone_else() -> None:
    import textwrap
    about(textwrap.dedent, text=str).ensures(never_longer=lambda result, text: len(result) <= len(text))
    assert look(textwrap.dedent).ok


def test_methods_get_a_self() -> None:
    about(Counter.up).ensures(more=lambda self, after: after.self.n == self.n + 1)
    about(Counter.bad).ensures(more=lambda self, after: after.self.n == self.n + 1)
    assert look(Counter.up).ok
    assert look(Counter.bad).broken[0].given == "Counter(10).bad()"


@dataclass
class Counter:
    n: int

    def up(self) -> None:
        self.n += 1

    def bad(self) -> None:
        self.n += self.n != 10


# Values


class Point(NamedTuple):
    x: int
    y: int


class Row(TypedDict, total=False):
    id: int


@pytest.mark.parametrize("tp", [int, str, float, bytes, bool, None, list[int], dict[str, int], set[str], tuple[int, str], tuple[int, ...], int | None,
                                Literal["a", "b"], Point, Row, Counter, datetime.datetime, Iterable[int], Callable[[int], str], Any, Annotated[int, Given(4)]])
def test_there_are_values_and_no_two_are_the_same(tp: Any) -> None:
    made = values(tp, Hints())
    assert made
    assert len(made) == len({repr(m) if not hasattr(m, "text") else m.text for m in made})


def test_what_the_code_compares_with_gets_tried() -> None:
    @ensures(lambda result: result != "oops")
    def f(n: int, s: str) -> str:
        return "oops" if n == 4711 and s == "magic" else ""

    assert look(f).broken[0].given.endswith("f(4711, 'magic')")


def test_a_type_nobody_can_make() -> None:
    with pytest.raises(NoValues):
        values(type("Odd", (), {"__init__": lambda self, x: None}), Hints())


# Strength


def scale(x: int, by: int) -> int:
    return x * by + 1


def test_strength_tells_a_weak_promise_from_a_strong_one() -> None:
    about(scale).ensures(lambda result: isinstance(result, int))
    p = next(p for p in reversed(uphold.REGISTRY) if p.target is scale)
    weak = [c.noticed for c in strength(scale, [p])]
    p.ensures.append(uphold.Rule("exact", lambda result, x, by: result - 1 == x * by))
    strong = [c.noticed for c in strength(scale, [p])]
    assert not all(weak)
    assert all(strong)
    assert look(scale).status != BROKEN


def halve(x: int) -> int:
    return x // 2


def test_laws_count_when_strength_is_measured() -> None:
    @law
    def twice_fits(x: int) -> bool:
        return 2 * halve(x) in (x, x - 1)

    p = next(p for p in reversed(uphold.REGISTRY) if p.target is twice_fits)
    assert all(c.noticed for c in strength(halve, [p]))
    assert halve(4) == 2


# Faults that the scoring on real libraries found


def test_a_law_may_call_an_argument_cls() -> None:
    @law
    def makes_one(cls: Annotated[type, Given(int, str)]) -> bool:
        return isinstance(cls(), cls)

    assert look(makes_one, "law").ok


def test_one_odd_promise_does_not_cost_the_whole_report(monkeypatch: pytest.MonkeyPatch) -> None:
    @ensures(lambda result: True)
    def f(x: int) -> int:
        return x

    def trips(_: Any) -> Any:
        raise KeyError("odd")

    monkeypatch.setattr("uphold.check.plan", trips)
    found = look(f)
    assert found.status == UNCHECKED
    assert "tripped" in found.why


def test_a_break_shows_more_than_one_case() -> None:
    @law
    def small(x: Annotated[int, Given(1, 20, 30, 40, 50)]) -> bool:
        return x < 10

    broken = look(small, "law").broken[0]
    assert [g.rsplit(".", 1)[1] for g in (broken.given, *broken.also)] == ["small(20)", "small(30)", "small(40)"]
    assert broken.times >= 4


def test_the_environment_is_put_back_and_nobody_types() -> None:
    import os

    @law
    def reads(x: bool) -> bool:
        os.environ["UPHOLD_TEST"] = "1"
        try:
            input()
        except EOFError:
            return "UPHOLD_TEST" in os.environ
        return False

    assert look(reads, "law").ok
    assert "UPHOLD_TEST" not in os.environ


def test_about_a_class_keeps() -> None:
    about(Counter).keeps(whole=lambda c: isinstance(c.n, int))
    assert look(Counter, "keeps").ok
