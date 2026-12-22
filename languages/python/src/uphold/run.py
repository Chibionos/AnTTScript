"""Runs one case of one function, and says which promise broke."""

from __future__ import annotations

import contextlib
import copy as _copy
import dataclasses
import datetime
import decimal
import dis
import fractions
import inspect
import itertools
import pathlib
import re
import signal
import threading
import traceback
import types
import warnings
from collections import abc
from collections.abc import Callable, Iterator
from types import SimpleNamespace
from typing import Any

import uphold

from . import effects
from .values import Failed, StandIn, fresh, show

SECONDS = 2.0  # of processor time for one case, so that a busy machine gives the same answer
ASLEEP = 15.0  # and on the clock, for code that only waits
LONGEST = 1000  # items read from an iterator that comes back

# Raised by Python itself when code trips. When code writes `raise TypeError(...)`, that's a decision.
SLIPS = (TypeError, AttributeError, LookupError, ArithmeticError, NameError, RecursionError, AssertionError, StopIteration, UnicodeError, RuntimeError)


@dataclasses.dataclass
class Broken:
    promise: str
    message: str
    given: str = ""
    raised_at: tuple[str, int] | None = None
    times: int = 1  # how many of the cases break it
    also: list[str] = dataclasses.field(default_factory=list)  # two more of them


@dataclasses.dataclass
class Skipped:
    """This case says nothing: a caller may not send it, or it can't be tried."""

    why: str = ""


PLAIN = (int, str, float, complex, bytes, type, types.FunctionType, pathlib.PurePath, datetime.date, datetime.time, datetime.timedelta, decimal.Decimal, fractions.Fraction, re.Pattern)


class TooLong(BaseException):
    pass


class Unanswerable(Exception):
    """A promise asks for something that isn't there. That's a mistake in the promise."""


def copy(value: Any) -> Any:
    if value is None or type(value) in (int, str, float, bool, bytes):
        return value
    try:
        return _copy.deepcopy(value)
    except Exception:
        return value


@contextlib.contextmanager
def limit(seconds: float) -> Iterator[None]:
    if not hasattr(signal, "setitimer") or not hasattr(signal, "SIGPROF") or threading.current_thread() is not threading.main_thread():
        yield
        return
    def stop(*_: Any) -> None:
        raise TooLong
    timers = ((signal.ITIMER_PROF, signal.SIGPROF, seconds), (signal.ITIMER_REAL, signal.SIGALRM, ASLEEP))
    before = [signal.signal(number, stop) for _, number, _ in timers]
    for timer, _, length in timers:
        signal.setitimer(timer, length)
    try:
        yield
    finally:
        for (timer, number, _), old in zip(timers, before, strict=True):
            signal.setitimer(timer, 0)
            signal.signal(number, old)


def ask(rule: uphold.Rule, have: dict[str, Any]) -> bool:
    """Runs a promise. It names what it needs as parameters."""
    wanted = {}
    for name, p in inspect.signature(rule.test).parameters.items():
        if name in have:
            wanted[name] = have[name]
        elif p.default is p.empty and p.kind not in (p.VAR_KEYWORD, p.VAR_POSITIONAL):
            raise Unanswerable(f'"{rule.name}" asks for {name!r}, and there is only {", ".join(sorted(have))}')
    try:
        answer = rule.test(**wanted)
        if isinstance(answer, types.GeneratorType):
            raise Unanswerable(f'"{rule.name}" gives a generator, which is always true. Did you mean all(...)?')
        return bool(answer)
    except (Unanswerable, TooLong, NotImplementedError):
        raise
    except Exception as error:
        raise Unanswerable(f'"{rule.name}" itself failed with {type(error).__name__}: {error}') from error


def shape(value: Any, deep: int = 6) -> Any:
    """What a value holds, in a form that can be compared even when its class has no `==`."""
    if deep == 0 or value is None or isinstance(value, PLAIN):
        return (type(value).__name__, repr(value))
    if isinstance(value, dict):
        return (type(value).__name__, [(shape(k, deep - 1), shape(v, deep - 1)) for k, v in value.items()])
    if isinstance(value, (list, tuple)):
        return (type(value).__name__, [shape(v, deep - 1) for v in value])
    if isinstance(value, (set, frozenset)):
        return (type(value).__name__, sorted(map(repr, value)))
    if isinstance(value, abc.Iterator):
        return ("an iterator",)
    if held := getattr(value, "__dict__", None):
        return (type(value).__name__, {k: shape(v, deep - 1) for k, v in held.items()})
    slots = [s for c in type(value).__mro__ for s in getattr(c, "__slots__", ()) if isinstance(s, str)]
    if slots:
        return (type(value).__name__, {s: shape(getattr(value, s, None), deep - 1) for s in slots})
    return (type(value).__name__, repr(value))


def _wrote_it(error: BaseException, target: Any) -> bool:
    """Whether the target's own package chose to raise this, with a `raise` of its own."""
    last = None
    for last in traceback.walk_tb(error.__traceback__):
        pass
    if last is None:
        return False
    frame, _ = last
    tb = error.__traceback__
    while tb and tb.tb_next:
        tb = tb.tb_next
    assert tb is not None
    code = frame.f_code.co_code
    ours = str(getattr(target, "__module__", "")).split(".")[0]
    theirs = str(frame.f_globals.get("__name__", "")).split(".")[0]
    return ours == theirs and dis.opname[code[tb.tb_lasti]] == "RAISE_VARARGS"


def _place(error: BaseException) -> tuple[str, int] | None:
    spots = [(f.f_code.co_filename, n) for f, n in traceback.walk_tb(error.__traceback__)]
    spots = [s for s in spots if "/uphold/" not in s[0] and not s[0].startswith("<")]
    return spots[-1] if spots else None


def drive(work: Any, cancel_at: int | None = None, log: list[Any] | None = None) -> tuple[Any, int, list[Any]]:
    """Runs a coroutine by hand. Returns its result, its number of waits, and the calls after a cancel."""
    import asyncio
    waits, mark, log = 0, None, [] if log is None else log
    try:
        step = work.send(None)
        while True:
            if step is not None:
                raise effects.CantTry("it waits on something that needs a running event loop")
            if cancel_at is not None and waits == cancel_at:
                mark = len(log)
                step = work.throw(asyncio.CancelledError())
                cancel_at = None
            else:
                step = work.send(None)
            waits += 1
    except StopIteration as stop:
        return stop.value, waits + 1, log[mark:] if mark is not None else []
    except asyncio.CancelledError:
        if mark is None:
            raise
        return None, waits + 1, log[mark:]
    finally:
        work.close()


def settle(result: Any) -> Any:
    if isinstance(result, abc.Iterator):
        return list(itertools.islice(result, LONGEST))
    return result


@dataclasses.dataclass
class Case:
    """How to call one function with one row of arguments."""

    p: uphold.Promises
    params: list[inspect.Parameter]
    kept: Callable[[Any], str | None]  # the broken `keeps` rule of a value, if any
    hidden: frozenset[str] = frozenset()  # arguments that get consumed or changed by nature
    last: Any = None  # what the last case returned

    def answer(self, row: tuple[Any, ...]) -> tuple[str, Any]:
        """Only what comes out, for comparing two ways to pass the same thing."""
        try:
            with limit(SECONDS), effects.watch(None), warnings.catch_warnings():
                warnings.simplefilter("ignore")
                return "returned", settle(self._call({q.name: fresh(v) for q, v in zip(self.params, row, strict=True)}))
        except (TooLong, effects.CantTry) as why:
            return "gave up", why
        except Exception as error:
            return "raised", error

    def text(self, row: tuple[Any, ...]) -> str:
        parts = []
        for p, v in zip(self.params, row, strict=True):
            if p.kind is p.VAR_POSITIONAL:
                parts += [show(x) for x in v]
            elif p.kind is p.VAR_KEYWORD:
                parts += [f"{k}={show(x)}" for k, x in v.items()]
            else:
                parts.append((f"{p.name}=" if p.kind is p.KEYWORD_ONLY else "") + show(v))
        name = self.p.name
        if self.params and self.params[0].name == "self" and "." in name:
            return f"{parts[0]}.{name.rsplit('.', 1)[1]}({', '.join(parts[1:])})"
        return f"{name}({', '.join(parts)})"

    def _call(self, args: dict[str, Any]) -> Any:
        spread: list[Any] = []
        named: dict[str, Any] = {}
        for p in self.params:
            v = args[p.name]
            if p.kind is p.VAR_POSITIONAL:
                spread += v
            elif p.kind is p.VAR_KEYWORD:
                named |= v
            elif p.kind is p.KEYWORD_ONLY:
                named[p.name] = v
            else:
                spread.append(v)
        return uphold.function(self.p.target)(*spread, **named)

    def try_it(self, row: tuple[Any, ...], cancel_at: int | None = None, small: bool = True) -> Broken | Skipped | None:
        """A large case that takes long or fills the memory says nothing. A small one does."""
        try:
            with limit(SECONDS if small else SECONDS / 10), warnings.catch_warnings():
                warnings.simplefilter("ignore")
                found = self._try(row, cancel_at)
        except TooLong:
            if not small:
                return Skipped()
            found = Broken("finishes", f"it was still going after {SECONDS:g} seconds")
        except effects.CantTry as why:
            return Skipped(str(why))
        except MemoryError:
            if not small:
                return Skipped()
            found = Broken("finishes", "it ran out of memory")
        if isinstance(found, Broken):
            if not small and "OverflowError" in found.message:
                return Skipped()
            found.given = found.given or self.text(row)
        return found

    def _try(self, row: tuple[Any, ...], cancel_at: int | None) -> Broken | Skipped | None:
        p = self.p
        args = {q.name: fresh(v) for q, v in zip(self.params, row, strict=True)}
        before = {q.name: fresh(v) for q, v in zip(self.params, row, strict=True)}
        log: list[Any] = []
        for name, v in args.items():
            if isinstance(who := getattr(v, "stand_in", None), StandIn):
                who.name, who.log = name, log
        for rule in p.requires:
            if not ask(rule, before):
                return Skipped()
        for rule in p.assumes:
            if not ask(rule, before):
                return Skipped()
        start = {n: shape(v) for n, v in args.items()} if p.kind == "function" else {}
        uphold._measures = []
        try:
            with effects.watch(p.touches):
                result = self._call(args)
                if inspect.iscoroutine(result):
                    result, waits, later = drive(result, cancel_at, log)
                    if cancel_at is not None:
                        return self._cancelled(before, args, later, cancel_at, waits)
                result = settle(result)
        except (TooLong, effects.CantTry, MemoryError):
            raise
        except effects.Undeclared as found:
            return Broken("touches", str(found))
        except Exception as error:
            return self._raised(error, before)
        finally:
            uphold._measures = None
        if p.kind == "law":
            return None if result or result is None else Broken("law", f"it is false for this case ({show(result)})")
        have = {**before, "result": result, "after": SimpleNamespace(**args), "log": log}
        self.last = result
        for rule in p.ensures:
            try:
                if not ask(rule, have):
                    return Broken(rule.name, f"it returned {show(result)}")
            except Unanswerable as why:
                if "itself failed" not in str(why):
                    raise
                return Broken(rule.name, f"it returned {show(result)}, and {why}")
        for rule in p.calls:
            if not ask(rule, have):
                return Broken(rule.name, f"it made these calls: {self._log(log)}")
        for value, what in [(result, "the result"), *((v, n) for n, v in args.items())]:
            if rule_name := self.kept(value):
                return Broken(rule_name, f"{what} breaks what every {type(value).__name__} keeps: {show(value)}")
        if result is not None:
            for name, was in start.items():
                if name not in p.changes and name not in self.hidden and shape(args[name]) != was:
                    return Broken("changes", f"it changed {name}, which its caller still holds, to {show(args[name])}")
        return None

    @staticmethod
    def _log(log: list[Any]) -> str:
        return ", ".join(f"{c.name}({', '.join(map(show, c.args))})" for c in log) or "none"

    def _cancelled(self, before: dict[str, Any], args: dict[str, Any], later: list[Any], at: int, waits: int) -> Broken | Skipped | None:
        if at >= waits:
            return Skipped("no such wait")
        have = {**before, "after": SimpleNamespace(**args), "log": later}
        for rule in self.p.cancelled:
            if not ask(rule, have):
                return Broken(rule.name, f"cancelled at wait {at + 1}, it then made these calls: {self._log(later)}")
        return None

    def _raised(self, error: Exception, before: dict[str, Any]) -> Broken | None:
        """Decides before it words anything, since printing a symbolic value would pin it down."""
        def broke(promise: str, more: str = "") -> Broken:
            return Broken(promise, f"it raised {type(error).__name__}: {str(error)[:200]}{more}", raised_at=_place(error))

        listed = self.p.raises
        if isinstance(error, Failed):
            return Broken("total", "it let a failed call through", raised_at=_place(error)) if listed == [] else None
        if isinstance(error, AssertionError):
            return Broken("claim", str(error) or "an assert is false", raised_at=_place(error))
        if self.p.kind == "law":
            return broke("law")
        if listed is None:
            slip = isinstance(error, SLIPS) and not _wrote_it(error, self.p.target) and type(error).__name__ not in (inspect.getdoc(self.p.target) or "")
            return broke("doesn't crash") if slip else None
        allowed = [r for r in listed if isinstance(error, r.kinds)]
        if not allowed:
            return broke("raises" if listed else "total", ", which it doesn't list")
        for r in allowed:
            if r.when is None or ask(uphold.Rule(f"raises {type(error).__name__}", r.when), before):
                return None
        return broke("raises", ", and nothing it lists allows that here")
