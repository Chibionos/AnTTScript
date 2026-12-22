"""The prover may give up. It may never call something proved that has a counterexample."""

import math
from typing import Any

import pytest

import uphold
from uphold import ensures, raises, requires
from uphold.check import BROKEN, KEPT, Found
from uphold.prove import prove

pytest.importorskip("crosshair")


def attempt(fn: Any, seconds: float = 4) -> Found:
    p = next(p for p in reversed(uphold.REGISTRY) if p.target is fn)
    found = Found(p.name, p.kind, KEPT)  # as if the small cases had missed it, so that the solver is what's tested
    prove(p, found, seconds)
    return found


@requires(lambda lo, hi: lo <= hi)
@ensures(inside=lambda result, lo, hi: lo <= result <= hi)
def clamp(x: int, lo: int, hi: int) -> int:
    return max(lo, min(x, hi))


@raises(ValueError, when=lambda have, want: want > have)
@ensures(never_negative=lambda result, have: result <= have)
@requires(lambda have, want: want > 0)
def take(have: int, want: int) -> int:
    if want > have:
        raise ValueError(want)
    return have - want


@pytest.mark.parametrize("fn", [clamp, take])
def test_true_and_proved(fn: Any) -> None:
    assert attempt(fn).proof == "proved"


@ensures(lambda result: result)
def far_number(x: int) -> bool:
    return x * x != 15241578750190521


@ensures(lambda result, a, b: result == a / b if b else True)
def big_division(a: int, b: int) -> float:
    return float(a) / float(b) if b and abs(a) < 2**60 and abs(b) < 2**60 else a / b if b else 0.0


@ensures(lambda result, s: len(result) == len(s))
def capital(s: str) -> str:
    return s.upper()


@ensures(lambda result: result)
def tenths(x: float) -> bool:
    return not math.isfinite(x) or x + 0.1 - 0.1 == x or abs(x) < 3


@ensures(lambda result, xs: result == sorted(xs))
def nearly_sorted(xs: list[int]) -> list[int]:
    return sorted(xs) if len(xs) != 5 else xs


@raises(ValueError, when=lambda n: n < 0)
def wrong_when(n: int) -> int:
    if n == 987654:
        raise ValueError
    return n


@ensures(lambda result, a, b: result == (a == b))
def loose(a: int, b: int) -> bool:
    return a == b or (a, b) == (31337, 1)


@ensures(lambda result: result)
def word(s: str) -> bool:
    return "xyzzy" not in s


@pytest.mark.parametrize("fn", [far_number, big_division, capital, tenths, nearly_sorted, wrong_when, loose, word])
def test_false_and_never_called_proved(fn: Any) -> None:
    assert attempt(fn).proof.startswith("not proved")


def test_a_case_from_the_solver_is_run_for_real() -> None:
    found = attempt(far_number)
    if "couldn't finish" not in found.proof:
        assert found.status == BROKEN
        assert "123456789" in found.broken[0].given
