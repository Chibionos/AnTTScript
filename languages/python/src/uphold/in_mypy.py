"""Broken promises as type errors. Put `plugins = ["uphold.in_mypy"]` under mypy's settings.

mypy says its plugin interface may change between releases, so this file stays
small. Each file with promises is checked once, in a process of its own, because
trying a promise runs your code and mypy itself never does.
"""

from __future__ import annotations

import functools
import json
import pathlib
import subprocess
import sys
import tempfile
from collections.abc import Callable
from typing import Any

from mypy.plugin import FunctionContext, Plugin
from mypy.types import Type

WRITES = {f"uphold.{name}" for name in ("requires", "ensures", "raises", "total", "changes", "touches", "calls", "cancelled", "types", "assume", "keeps", "lawful", "law", "about")}


@functools.cache
def _broken(path: str) -> list[tuple[int, str]]:
    """The line of each promise that broke, and what to say about it."""
    with tempfile.TemporaryDirectory() as folder:
        out = pathlib.Path(folder) / "report.sarif"
        run = subprocess.run([sys.executable, "-m", "uphold", "check", path, "--sarif", str(out), "--seconds", "1"], capture_output=True, text=True, check=False)
        if not out.exists():
            return [] if "no promises here" in run.stdout else [(0, f"uphold couldn't check this file: {run.stderr.strip().splitlines()[-1:]}")]
        results: list[dict[str, Any]] = json.loads(out.read_text())["runs"][0]["results"]
    return [(r["properties"]["line"], r["message"]["text"]) for r in results if r["level"] == "error"]


class Uphold(Plugin):
    def __init__(self, options: Any) -> None:
        super().__init__(options)
        self._said: set[tuple[str, int, str]] = set()

    def get_function_hook(self, fullname: str) -> Callable[[FunctionContext], Type] | None:
        return self._look if fullname in WRITES else None

    def _look(self, ctx: FunctionContext) -> Type:
        path = ctx.api.path
        for line, message in _broken(path):
            if line in (0, ctx.context.line) and (path, line, message) not in self._said:
                self._said.add((path, line, message))
                ctx.api.fail(message, ctx.context)
        return ctx.default_return_type


def plugin(_: str) -> type[Plugin]:
    return Uphold
