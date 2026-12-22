"""The `uphold` command."""

from __future__ import annotations

import argparse
import functools
import importlib
import importlib.util
import inspect
import json
import multiprocessing
import os
import pathlib
import sys
from collections.abc import Callable
from types import ModuleType
from typing import Any, cast

import uphold

from .check import KEPT, Found, Settings, check
from .prove import prove
from .report import code, sarif, text
from .strength import functions, strength


def load(place: str) -> list[ModuleType]:
    """A module by name, or every module in a file or folder."""
    path = pathlib.Path(place)
    if not path.exists():
        if "" not in sys.path:
            sys.path.insert(0, "")
        return [importlib.import_module(place)]
    files = [path] if path.is_file() else sorted(f for f in path.rglob("*.py") if not any(part.startswith((".", "__pycache__")) for part in f.parts))
    return [_load(f.resolve()) for f in files]


def _load(file: pathlib.Path) -> ModuleType:
    root, parts = file.parent, [file.stem] if file.stem != "__init__" else []
    while (root / "__init__.py").exists():
        parts.insert(0, root.name)
        root = root.parent
    if str(root) not in sys.path:
        sys.path.append(str(root))  # last, so a file named token.py doesn't hide Python's own
    name = ".".join(parts)
    known = sys.modules.get(name)
    there = getattr(known, "__file__", None) or getattr(importlib.util.find_spec(name), "origin", None)
    if pathlib.Path(there or "").resolve() == file:
        return importlib.import_module(name)
    spec = importlib.util.spec_from_file_location(f"{root.name}__{name}", file)  # another file has this name
    assert spec and spec.loader
    module = importlib.util.module_from_spec(spec)
    sys.modules[spec.name] = module
    spec.loader.exec_module(module)
    return module


def promises_in(modules: list[ModuleType]) -> list[uphold.Promises]:
    names = {m.__name__ for m in modules}
    return [p for p in uphold.REGISTRY if p.where in names]


def unpromised(modules: list[ModuleType]) -> list[uphold.Promises]:
    """Every public function and method that has types and promises nothing yet. What it owes anyway is still checked."""
    known = {id(p.target) for p in uphold.REGISTRY}
    out = []
    for m in modules:
        places = [m, *(c for c in vars(m).values() if inspect.isclass(c) and c.__module__ == m.__name__ and not c.__name__.startswith("_"))]
        for place in places:
            for name, fn in list(vars(place).items()):
                fn = inspect.unwrap(fn) if inspect.isfunction(fn) else fn
                if name.startswith("_") or not inspect.isfunction(fn) or fn.__module__ != m.__name__ or not fn.__annotations__ or id(fn) in known:
                    continue
                known.add(id(fn))
                out.append(uphold.Promises(fn, "function", m.__name__, fn.__code__.co_firstlineno))
    return out


def check_modules(*places: str, settings: Settings | None = None) -> list[Found]:
    """Checks files, folders or modules by name."""
    return [check(p, settings) for p in promises_in([m for place in places for m in load(place)])]


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="uphold", description="Checks the promises in Python code.")
    parser.add_argument("command", choices=["check", "prove", "strength"], help="check tries cases, prove also asks a solver about every input, strength changes the code to see if the promises notice")
    parser.add_argument("places", nargs="+", help="files, folders or module names")
    parser.add_argument("--sarif", metavar="FILE", help="also write the report as SARIF")
    parser.add_argument("--seconds", type=float, default=10.0, help="the longest to spend on one function, or on one proof (10)")
    parser.add_argument("--cases", type=int, default=5_000, help="small cases for each function (5,000)")
    parser.add_argument("--all", action="store_true", help="also check typed functions that promise nothing: no crashes, no changed arguments")
    parser.add_argument("--of", action="append", default=[], metavar="MODULE:FUNCTION", help="with strength, the function to change, for promises that are laws")
    parser.add_argument("-q", "--quiet", action="store_true", help="leave out what was kept")
    args = parser.parse_args(argv)
    modules = [m for place in args.places for m in load(place)]
    found_promises = promises_in(modules) + (unpromised(modules) if args.all else [])
    if not found_promises:
        print("no promises here")
        return 2
    if args.command == "strength":
        return _strength(found_promises, args.of)

    def work(p: uphold.Promises) -> Found:
        f = check(p, Settings(args.cases, args.seconds))
        if args.command == "prove" and f.status == KEPT:
            prove(p, f, args.seconds)
        return f

    found = _each(found_promises, work)
    print(text(found, args.quiet))
    if args.sarif:
        pathlib.Path(args.sarif).write_text(json.dumps(sarif(found), indent=2, ensure_ascii=False) + "\n")
    return code(found)


_todo: tuple[list[uphold.Promises], Callable[[uphold.Promises], Found]]


def _one(i: int) -> Found:
    return _todo[1](_todo[0][i])


def _each(promises: list[uphold.Promises], work: Callable[[uphold.Promises], Found]) -> list[Found]:
    """One process for each processor, where the system can copy a running one."""
    global _todo
    jobs = min(len(promises), os.cpu_count() or 1)
    if jobs < 2 or "fork" not in multiprocessing.get_all_start_methods() or sys.platform == "darwin":
        return [work(p) for p in promises]
    _todo = (promises, work)
    with multiprocessing.get_context("fork").Pool(jobs) as pool:
        return pool.map(_one, range(len(promises)), chunksize=1)


def _strength(promises: list[uphold.Promises], of: list[str]) -> int:
    missed = total = 0
    named = [functools.reduce(getattr, path.split("."), importlib.import_module(module)) for module, _, path in (o.partition(":") for o in of)]
    for fn in [inspect.unwrap(cast(Any, n)) for n in named] or functions(promises):
        changes = strength(fn, promises)
        slipped = [c for c in changes if not c.noticed]
        missed, total = missed + len(slipped), total + len(changes)
        print(f"{fn.__qualname__}: noticed {len(changes) - len(slipped)} of {len(changes)} changes")
        for c in slipped:
            print(f"  line {c.line}: {c.what}")
    print(f"\n{total - missed} of {total} changes noticed. A change that makes no difference can't be.")
    return 0 if total else 2


if __name__ == "__main__":
    raise SystemExit(main())
