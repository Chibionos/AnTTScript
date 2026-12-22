"""Every example is kept, and its broken twin is refused by the promise it's about."""

import pathlib

import pytest

from uphold.__main__ import check_modules
from uphold.check import BROKEN, Found

EXAMPLES = pathlib.Path(__file__).parent.parent / "examples"
BREAKS = {
    "average": "takes what it says",
    "booking": "inside_both",
    "inbox": "the_newest",
    "money": "hash",
    "next_page": "doesn't crash",
    "page_count": "claim",
    "port_setting": "total",
    "query_text": "law",
    "recent": "no_repeats",
    "retry": "at_most_three",
    "save_note": "says_nothing",
    "slug": "tidy",
    "split_bill": "adds_up",
    "still_good": "touches",
    "tick_all": "all_or_none",
    "with_defaults": "changes",
    "withdraw": "raises",
}


def test_no_example_is_left_out() -> None:
    for side in ("kept", "broken"):
        assert {f.stem for f in (EXAMPLES / side).glob("*.py")} == set(BREAKS)


@pytest.mark.parametrize("name", BREAKS)
def test_the_right_one_is_kept(name: str) -> None:
    found = check_modules(str(EXAMPLES / "kept" / f"{name}.py"))
    assert found
    assert [f for f in found if not f.ok] == []


@pytest.mark.parametrize(("name", "promise"), BREAKS.items())
def test_the_wrong_one_is_refused(name: str, promise: str) -> None:
    found: list[Found] = check_modules(str(EXAMPLES / "broken" / f"{name}.py"))
    broken = {b.promise for f in found if f.status == BROKEN for b in f.broken}
    assert promise in broken
