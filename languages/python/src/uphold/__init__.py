"""Typed promises for ordinary Python.

Each promise is a decorator that hands back the very same function or class. It
only writes the promise down, so your code runs exactly as fast as before.
`uphold check` reads the promises and tries to break them.
"""

import sys
from collections.abc import Callable
from dataclasses import dataclass, field
from typing import Any, Protocol

Function = Callable[..., Any]
Test = Callable[..., Any]

class Writer(Protocol):
    """A decorator that hands back exactly what it was given."""

    def __call__[T](self, target: T, /) -> T: ...


EFFECTS = frozenset({"files", "network", "processes", "environment", "clock", "chance"})

__all__ = [
    "about", "assume", "calls", "cancelled", "changes", "decreases", "ensures", "keeps", "law",
    "lawful", "raises", "requires", "todo", "total", "touches", "types",
]


@dataclass
class Rule:
    """One named condition. `test` asks for what it needs by parameter name."""

    name: str
    test: Test


@dataclass
class Raises:
    kinds: tuple[type[BaseException], ...]
    when: Test | None


@dataclass
class Promises:
    """Everything one function, law or class has promised."""

    target: Any
    kind: str  # "function", "law", "keeps" or "lawful"
    where: str  # the module the promise was written in
    line: int = 0
    requires: list[Rule] = field(default_factory=list)
    ensures: list[Rule] = field(default_factory=list)
    raises: list[Raises] | None = None  # None: nothing said about exceptions
    changes: set[str] = field(default_factory=set)
    touches: frozenset[str] | None = None
    calls: list[Rule] = field(default_factory=list)
    cancelled: list[Rule] = field(default_factory=list)
    assumes: list[Rule] = field(default_factory=list)
    types: dict[str, Any] = field(default_factory=dict)
    shown: Test | None = None

    @property
    def name(self) -> str:
        return str(getattr(self.target, "__qualname__", self.target))


REGISTRY: list[Promises] = []


def _place() -> tuple[str, int]:
    """The module and line outside this package that is writing a promise."""
    frame = sys._getframe(1)
    while frame.f_back and frame.f_globals.get("__name__") == __name__:
        frame = frame.f_back
    return str(frame.f_globals.get("__name__", "?")), frame.f_lineno


def _of(target: Any, kind: str = "function") -> Promises:
    """The promises written on `target` by the module that is asking."""
    where, line = _place()
    for p in reversed(REGISTRY):
        if p.target is target and p.kind == kind and p.where == where:
            return p
    promises = Promises(target, kind, where, line)
    REGISTRY.append(promises)
    return promises


def _rules(word: str, tests: tuple[Test, ...], named: dict[str, Test]) -> list[Rule]:
    many = len(tests) > 1
    rules = [Rule(f"{word} {i}" if many else word, t) for i, t in enumerate(tests, 1)]
    return rules + [Rule(name, t) for name, t in named.items()]


def requires(*tests: Test, **named: Test) -> Writer:
    """What every caller must make true. Parameters are matched by name."""
    def write[T](fn: T) -> T:
        _of(fn).requires[:0] = _rules("requires", tests, named)
        return fn
    return write


def ensures(*tests: Test, **named: Test) -> Writer:
    """What the function delivers.

    A test may ask for `result`, for any argument as it was at the call, and for
    `after`, which holds the arguments as they are once the function is done.
    """
    def write[T](fn: T) -> T:
        _of(fn).ensures[:0] = _rules("ensures", tests, named)
        return fn
    return write


def raises(*kinds: type[BaseException], when: Test | None = None) -> Writer:
    """The only exceptions that may come out, and only `when` this holds at the call."""
    def write[T](fn: T) -> T:
        p = _of(fn)
        p.raises = [Raises(kinds, when), *(p.raises or [])]
        return fn
    return write


def total[F: Function](fn: F) -> F:
    """It finishes and raises nothing."""
    p = _of(fn)
    p.raises = p.raises or []
    return fn


def changes(*names: str) -> Writer:
    """The arguments this function changes on purpose. It leaves all others alone."""
    def write[T](fn: T) -> T:
        _of(fn).changes |= set(names)
        return fn
    return write


def touches(*effects: str) -> Writer:
    """The only outside things it uses. `@touches()` means none at all."""
    if unknown := set(effects) - EFFECTS:
        raise ValueError(f"unknown effects {sorted(unknown)}, pick from {sorted(EFFECTS)}")
    def write[T](fn: T) -> T:
        _of(fn).touches = frozenset(effects)
        return fn
    return write


def calls(*tests: Test, **named: Test) -> Writer:
    """Rules about the calls it makes through its arguments. A test asks for `log`."""
    def write[T](fn: T) -> T:
        _of(fn).calls[:0] = _rules("calls", tests, named)
        return fn
    return write


def cancelled(*tests: Test, **named: Test) -> Writer:
    """What holds when an async function is cancelled at any wait. `log` holds the later calls."""
    def write[T](fn: T) -> T:
        _of(fn).cancelled[:0] = _rules("cancelled", tests, named)
        return fn
    return write


def types(**hints: Any) -> Writer:
    """Types to try instead of the annotations, for code that has none or has wide ones."""
    def write[T](fn: T) -> T:
        _of(fn).types |= hints
        return fn
    return write


def assume(reason: str, test: Test) -> Writer:
    """Taken as true without a check, and listed in every report."""
    def write[T](fn: T) -> T:
        _of(fn).assumes.append(Rule(reason, test))
        return fn
    return write


def keeps(*tests: Test, **named: Test) -> Writer:
    """What every value of a class keeps, from its creation on and after each public method."""
    def write[T](cls: T) -> T:
        _of(cls, "keeps").ensures[:0] = _rules("keeps", tests, named)
        return cls
    return write


def lawful(shown: Test | None = None) -> Writer:
    """`==`, `hash` and `<` obey the laws that dicts, sets and sorting rely on.

    With `shown`, two values that are equal also show the same.
    """
    def write[T](cls: T) -> T:
        _of(cls, "lawful").shown = shown
        return cls
    return write


def law[F: Function](fn: F) -> F:
    """This function returns true for all arguments of its types."""
    _of(fn, "law")
    return fn


def todo(*_: Any, **__: Any) -> bool:
    """A rule nobody has written yet. It's reported, and it never passes."""
    raise NotImplementedError("uphold.todo")


def function(target: Any) -> Function:
    """The function itself, also when `target` is a property."""
    return target.fget if isinstance(target, property) and target.fget else target


_measures: list[tuple[int, int, int]] | None = None


def decreases(measure: int) -> None:
    """A whole number, never below 0, that shrinks on every turn of a loop or call to itself."""
    if _measures is None:
        return
    if measure < 0:
        raise AssertionError(f"decreases went below 0, to {measure}")
    frame = sys._getframe(1)
    here, spot = id(frame), hash((frame.f_code, frame.f_lineno))
    for i in range(len(_measures) - 1, -1, -1):
        seen, where, last = _measures[i]
        if where == spot and (seen == here or _calls(frame, seen)):
            if measure >= last:
                raise AssertionError(f"decreases didn't go down: {last}, then {measure}")
            break
    _measures.append((here, spot, measure))


def _calls(frame: Any, caller: int) -> bool:
    while frame := frame.f_back:
        if id(frame) == caller:
            return True
    return False


class About:
    """Promises about code you don't want to touch, written in a file of your own."""

    def __init__(self, target: Any, hints: dict[str, Any]) -> None:
        self._p = _of(target)
        self._p.types |= hints

    def _add(self, write: Callable[[Any], Any]) -> "About":
        write(self._p.target)
        return self

    def keeps(self, *tests: Test, **named: Test) -> "About":
        """For a class: what each of its values keeps."""
        REGISTRY[:] = [p for p in REGISTRY if p is not self._p]
        self._p.kind = "keeps"
        REGISTRY.append(self._p)
        return self.ensures(*tests, **named)

    def requires(self, *tests: Test, **named: Test) -> "About":
        self._p.requires += _rules("requires", tests, named)
        return self

    def ensures(self, *tests: Test, **named: Test) -> "About":
        self._p.ensures += _rules("ensures", tests, named)
        return self

    def raises(self, *kinds: type[BaseException], when: Test | None = None) -> "About":
        self._p.raises = [*(self._p.raises or []), Raises(kinds, when)]
        return self

    def total(self) -> "About":
        self._p.raises = self._p.raises or []
        return self

    def changes(self, *names: str) -> "About":
        self._p.changes |= set(names)
        return self

    def touches(self, *effects: str) -> "About":
        return self._add(touches(*effects))

    def calls(self, *tests: Test, **named: Test) -> "About":
        self._p.calls += _rules("calls", tests, named)
        return self

    def cancelled(self, *tests: Test, **named: Test) -> "About":
        self._p.cancelled += _rules("cancelled", tests, named)
        return self

    def assume(self, reason: str, test: Test) -> "About":
        self._p.assumes.append(Rule(reason, test))
        return self


def about(target: Any, /, **hints: Any) -> "About":
    """Start promises about `target`. Name a type for each argument that has no useful one."""
    return About(target, hints)


