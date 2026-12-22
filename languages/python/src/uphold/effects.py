"""What code touches outside its own arguments.

Two ways. While code runs, an audit hook sees files, the network and processes,
and stops them, so trying a promise never does real damage. Changes to the
environment are undone. The clock, chance and
the environment raise no such events, so those are found by reading the code.
"""

from __future__ import annotations

import contextlib
import datetime
import dis
import inspect
import io
import os
import random
import secrets
import sys
import time
import types
import uuid
from collections.abc import Iterator
from typing import Any

import uphold

EVENTS = {
    "open": "files", "os.": "files", "shutil.": "files", "tempfile.": "files", "glob.": "files", "pathlib.": "files",
    "socket.": "network", "urllib.": "network", "http.": "network", "smtplib.": "network", "ftplib.": "network",
    "subprocess.": "processes", "os.system": "processes", "os.fork": "processes", "os.exec": "processes", "os.spawn": "processes",
    "os.putenv": "", "os.unsetenv": "",  # undone after each promise
    "os.posix_spawn": "processes", "os.kill": "processes", "signal.pthread_kill": "processes",
}

KNOWN: list[tuple[str, tuple[Any, ...]]] = [
    ("clock", (time.time, time.time_ns, time.monotonic, time.perf_counter, time.localtime, time.gmtime, time.ctime, time.sleep,
               datetime.datetime.now, datetime.datetime.today, datetime.datetime.utcnow, datetime.date.today)),
    ("chance", (random.random, random.randint, random.choice, random.choices, random.shuffle, random.sample, random.uniform,
                random.randrange, random.gauss, secrets.token_hex, secrets.token_bytes, secrets.token_urlsafe, secrets.choice,
                secrets.randbelow, uuid.uuid4, uuid.uuid1, os.urandom)),
    ("environment", (os.environ, os.getenv, os.getcwd)),
    ("files", (open, os.stat, os.listdir, os.scandir, os.path.exists, os.path.isfile, os.path.isdir)),
]


class CantTry(BaseException):
    """The code reached for something outside, so this case can't be tried here."""


class Undeclared(BaseException):
    """The code reached for something it says it doesn't touch."""


_active: list[frozenset[str] | None] = []


def _hook(event: str, args: tuple[Any, ...]) -> None:
    if not _active:
        return
    kind = max(((len(k), v) for k, v in EVENTS.items() if event == k or (k.endswith(".") and event.startswith(k)) or event.startswith(k + "_")), default=None)
    if kind is None or not kind[1]:
        return
    frame: Any = sys._getframe(1)
    while frame:  # importing a module opens files, and that's fine
        if frame.f_code.co_filename.startswith("<frozen importlib"):
            return
        frame = frame.f_back
    allowed = _active[-1]
    if allowed is not None and kind[1] not in allowed:
        raise Undeclared(f"it uses {kind[1]} ({event}), and doesn't say so")
    raise CantTry(f"it uses {kind[1]} ({event}), which is blocked while promises are tried")


_installed = False


@contextlib.contextmanager
def watch(allowed: frozenset[str] | None) -> Iterator[None]:
    global _installed
    if not _installed:
        sys.addaudithook(_hook)
        _installed = True
    _active.append(allowed)
    try:
        yield
    finally:
        _active.pop()


@contextlib.contextmanager
def tidy() -> Iterator[None]:
    """Nobody is there to type, and the environment is put back at the end."""
    before, typed = dict(os.environ), sys.stdin
    sys.stdin = io.StringIO()
    try:
        yield
    finally:
        sys.stdin = typed
        if os.environ != before:
            os.environ.clear()
            os.environ.update(before)


def _same(a: Any, b: Any) -> bool:
    try:
        return a is b or (callable(a) and bool(a == b))
    except Exception:
        return False


def _effect_of(value: Any) -> str | None:
    for kind, things in KNOWN:
        if any(_same(value, t) for t in things):
            return kind
    return None


def read(fn: Any) -> list[tuple[str, str, int]]:
    """Every clock, chance, environment or file use in a function and the helpers in its own package."""
    found: list[tuple[str, str, int]] = []
    seen: set[Any] = set()

    def visit(code: types.CodeType, scope: dict[str, Any], deep: int) -> None:
        if code in seen or deep > 6:
            return
        seen.add(code)
        value: Any = None
        path, line = "", code.co_firstlineno
        for op in dis.get_instructions(code):
            line = (op.positions.lineno if op.positions else None) or line
            if op.opname in ("LOAD_GLOBAL", "LOAD_NAME"):
                name = str(op.argval)
                builtins = scope.get("__builtins__", {})
                builtins = builtins if isinstance(builtins, dict) else vars(builtins)
                value, path = scope.get(name, builtins.get(name)), name
            elif op.opname in ("LOAD_ATTR", "LOAD_METHOD") and value is not None:
                value, path = inspect.getattr_static(value, str(op.argval), None) if isinstance(value, type) and not hasattr(value, str(op.argval)) else getattr(value, str(op.argval), None), f"{path}.{op.argval}"
            elif op.opname in ("PUSH_NULL", "CACHE", "RESUME"):
                continue
            else:
                value = None
                continue
            if kind := _effect_of(value):
                found.append((kind, path, line))
            elif isinstance(value, types.FunctionType) and value.__module__.split(".")[0] == str(scope.get("__name__")).split(".")[0]:
                visit(value.__code__, value.__globals__, deep + 1)
        for const in code.co_consts:
            if isinstance(const, types.CodeType):
                visit(const, scope, deep)

    fn = inspect.unwrap(uphold.function(fn))
    if hasattr(fn, "__code__"):
        visit(fn.__code__, fn.__globals__, 0)
    return found
