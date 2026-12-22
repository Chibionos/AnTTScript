"""Each promise as a test. Put `uphold = ["src/shop"]` under pytest's settings, or run `pytest --uphold src/shop`."""

from __future__ import annotations

import pathlib
from collections.abc import Iterator
from typing import Any

import pytest

import uphold

from .check import BROKEN, UNCHECKED, Found, check
from .report import text


def pytest_addoption(parser: pytest.Parser) -> None:
    parser.addini("uphold", "files and folders whose promises are tests", type="paths", default=[])
    parser.addoption("--uphold", action="append", default=[], metavar="PATH", help="also check the promises in this file or folder")


def pytest_collect_file(file_path: pathlib.Path, parent: pytest.Collector) -> pytest.Collector | None:
    if file_path.suffix == ".py" and any(file_path.is_relative_to(p) for p in _places(parent.config)):
        return Promised.from_parent(parent, path=file_path)
    return None


def pytest_configure(config: pytest.Config) -> None:
    """Pytest only looks where it's told to, so tell it about these too."""
    for place in _places(config):
        if config.args and str(place) not in config.args and not any(place.is_relative_to(pathlib.Path(a.split("::")[0]).resolve()) for a in config.args):
            config.args.append(str(place))


def _places(config: pytest.Config) -> list[pathlib.Path]:
    said = [pathlib.Path(p).resolve() for p in config.getoption("--uphold")]
    return [*config.getini("uphold"), *said]


class Promised(pytest.File):
    def collect(self) -> Iterator[pytest.Item]:
        from .__main__ import load, promises_in
        for p in promises_in(load(str(self.path))):
            yield PromiseItem.from_parent(self, name=f"{p.name} ({p.kind})" if p.kind != "function" else p.name, promises=p)


class Broke(Exception):
    pass


class PromiseItem(pytest.Item):
    def __init__(self, *, promises: uphold.Promises, **kwargs: Any) -> None:
        super().__init__(**kwargs)
        self.promises = promises

    def runtest(self) -> None:
        found: Found = check(self.promises)
        if found.status == BROKEN:
            raise Broke(text([found]).rsplit("\n\n", 1)[0])
        if found.status == UNCHECKED:
            pytest.skip(f"not checked: {found.why}")

    def repr_failure(self, excinfo: pytest.ExceptionInfo[BaseException], style: Any = None) -> Any:
        return str(excinfo.value) if isinstance(excinfo.value, Broke) else super().repr_failure(excinfo, style)

    def reportinfo(self) -> tuple[pathlib.Path, int, str]:
        return self.path, max(0, self.promises.line - 1), self.name
