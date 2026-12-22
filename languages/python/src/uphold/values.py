"""Small values for a type, the simplest first."""

from __future__ import annotations

import dataclasses
import datetime as dt
import decimal
import enum
import fractions
import functools
import inspect
import io
import itertools
import os
import pathlib
import random
import re
import types
import typing
from collections import abc
from collections.abc import Callable, Generator, Iterator
from typing import Any

MOST = 60  # values of one type, before arguments are combined


class NoValues(Exception):
    """The type is one we can't make values for."""


class Refused:
    """The class itself wouldn't take these arguments."""


class Failed(Exception):
    """What a stand-in raises when it plays a call that fails."""


class StandIn:
    """What a function argument answers, and the log of the calls it got."""

    def __init__(self, answer: Any = None, fails: bool = False, waits: bool = False) -> None:
        self.name, self.answer, self.fails, self.waits = "call", answer, fails, waits
        self.log: list[Call] = []

    def called(self, args: tuple[Any, ...], kwargs: dict[str, Any]) -> Any:
        self.log.append(Call(self.name, args, kwargs))
        return self._later() if self.waits else self._now()

    def _now(self) -> Any:
        if self.fails:
            raise Failed(self.name)
        return self.answer

    async def _later(self) -> Any:
        await _Pause()
        return self._now()

    def __repr__(self) -> str:
        what = "that fails" if self.fails else f"returning {self.answer!r}"
        return f"<{'async ' if self.waits else ''}function {what}>"


def stand_in(answer: Any = None, fails: bool = False, waits: bool = False) -> Any:
    """A real function, since code may look at one as well as call it."""
    who = StandIn(answer, fails, waits)

    def call(*args: Any, **kwargs: Any) -> Any:
        return who.called(args, kwargs)

    call.stand_in = who  # type: ignore[attr-defined]
    return call


class _Pause:
    def __await__(self) -> Generator[None]:
        yield None


@dataclasses.dataclass(frozen=True)
class Call:
    name: str
    args: tuple[Any, ...]
    kwargs: dict[str, Any]


class Made:
    """An object, with the calls that made it, so a report can show them."""

    __slots__ = ("make", "text")

    def __init__(self, make: Callable[[], Any], text: str) -> None:
        self.make, self.text = make, text


@dataclasses.dataclass
class Hints:
    """What the code itself suggests: numbers and words it compares with."""

    numbers: list[int] = dataclasses.field(default_factory=list)
    words: list[str] = dataclasses.field(default_factory=list)
    keeps: Callable[[Any], bool] = lambda _: True
    depth: int = 0

    def deeper(self) -> Hints:
        if self.depth > 4:
            raise NoValues("a type nested more than 4 deep")
        return dataclasses.replace(self, depth=self.depth + 1)


def read_code(fn: Any, deep: int = 2) -> Hints:
    """Collects the numbers and words in a function and in the helpers it names."""
    hints, seen = Hints(), set()

    def constants(value: Any) -> None:
        if isinstance(value, bool) or value is None:
            return
        if isinstance(value, int) and abs(value) < 2**70:
            hints.numbers += [value, value - 1, value + 1]
        elif isinstance(value, str) and 0 < len(value) <= 24 and "\n" not in value.strip("\n"):
            hints.words.append(value)
        elif isinstance(value, (tuple, frozenset, list, set, dict)) and len(value) <= 20:
            for v in value:
                constants(v)

    def visit(code: types.CodeType, scope: dict[str, Any], left: int) -> None:
        if code in seen:
            return
        seen.add(code)
        docs = code.co_consts[:1] if code.co_flags & 0x4000000 or (code.co_consts and isinstance(code.co_consts[0], str)) else ()
        for value in code.co_consts:
            if isinstance(value, types.CodeType):
                visit(value, scope, left)
            elif not (docs and value is docs[0] and len(str(value)) > 24):
                constants(value)
        for name in code.co_names:
            other = scope.get(name)
            if isinstance(other, types.FunctionType) and left and other.__module__ == scope.get("__name__"):
                visit(other.__code__, other.__globals__, left - 1)
            else:
                constants(other)

    fn = inspect.unwrap(fn)
    if code := getattr(fn, "__code__", None):
        visit(code, fn.__globals__, deep)
    hints.numbers = list(dict.fromkeys(hints.numbers))
    hints.words = list(dict.fromkeys(hints.words))[:16]
    return hints


def _mix(*lists: list[Any]) -> list[Any]:
    """Takes turns between lists, so no one source crowds out the others."""
    out = [v for row in itertools.zip_longest(*lists, fillvalue=_mix) for v in row if v is not _mix]
    return out


def _unique(values: list[Any]) -> list[Any]:
    seen, out = set(), []
    for v in values:
        key = (type(v), v.text if isinstance(v, Made) else repr(v))
        if key not in seen:
            seen.add(key)
            out.append(v)
    return out


def _text(h: Hints) -> list[str]:
    words = h.words
    plain = ["", "a", "b", " ", "ab", "aa", "A", "0", "1", "-1", "a b", "é", "\n", "ba", "10", " a", "a ", "aba"]
    joined = [x for w in words[:8] for x in (w + "a", "a" + w, "a" + w + "b", w + w)]
    pairs = [a + b for a, b in itertools.permutations(words[:6], 2)]
    return _unique(plain[:3] + _mix(plain[3:], words, joined, pairs))[:MOST]


def _numbers(h: Hints) -> list[int]:
    return _unique([0, 1, -1, 2, 3, *h.numbers[:30], 5, 10, -2, 7, 100])[:MOST]


def _lists(items: list[Any], longest: int = 3) -> list[list[Any]]:
    out: list[list[Any]] = [[]]
    for n in range(1, longest + 1):
        few = items[: {1: 12, 2: 5, 3: 3}.get(n, 2)]
        out += [list(t) for t in itertools.product(few, repeat=n)]
    if len(items) > 4:
        out += [items[:5], items[4::-1], items[:5] * 2]
    return out


def _dates() -> list[dt.date]:
    return [dt.date(2024, 1, 1), dt.date(2024, 2, 29), dt.date(2023, 12, 31), dt.date(2025, 3, 31),
            dt.date(2024, 11, 3), dt.date(1, 1, 1), dt.date(9999, 12, 31)]


def _datetimes() -> list[dt.datetime]:
    utc = dt.UTC
    return [dt.datetime(2024, 1, 1), dt.datetime(2024, 2, 29, 23, 59, 59, 999999), dt.datetime(2024, 1, 1, tzinfo=utc),
            dt.datetime(2023, 12, 31, 12, 30, tzinfo=dt.timezone(dt.timedelta(hours=5, minutes=30))),
            dt.datetime(2024, 11, 3, 1, 30)]


SIMPLE: dict[Any, Callable[[Hints], list[Any]]] = {
    int: _numbers,
    str: _text,
    bool: lambda _: [False, True],
    type(None): lambda _: [None],
    float: lambda h: _unique([0.0, 1.0, -1.0, 0.5, 0.1, 2.5, *map(float, h.numbers[:12]), 1e16, 1 / 3]),
    complex: lambda _: [0j, 1j, 1 + 0j],
    bytes: lambda h: [b"", b"a", b"\x00", b"\xff", b"ab", *(w.encode() for w in h.words[:12])],
    bytearray: lambda _: [bytearray(), bytearray(b"a")],
    dt.date: lambda _: _dates(),
    dt.datetime: lambda _: _datetimes(),
    dt.time: lambda _: [dt.time(), dt.time(23, 59, 59, 999999), dt.time(12, 30)],
    dt.timedelta: lambda _: [dt.timedelta(n) for n in (0, 1, -1)] + [dt.timedelta(seconds=1), dt.timedelta(microseconds=1), dt.timedelta(days=400, seconds=3661)],
    dt.timezone: lambda _: [dt.UTC, dt.timezone(dt.timedelta(hours=-8))],
    decimal.Decimal: lambda _: [decimal.Decimal(s) for s in ("0", "1", "-1", "0.1", "0.005", "2.675", "1E+3")],
    fractions.Fraction: lambda _: [fractions.Fraction(*t) for t in ((0, 1), (1, 1), (-1, 1), (1, 3), (5, 2))],
    pathlib.Path: lambda _: [pathlib.Path(s) for s in (".", "a", "a/b", "/a", "a.txt")],
    os.PathLike: lambda _: [pathlib.Path(s) for s in (".", "a", "a/b", "/a", "a.txt")],
    typing.TextIO: lambda h: [io.StringIO(s) for s in _text(h)[:20]],
    typing.BinaryIO: lambda h: [io.BytesIO(s.encode()) for s in _text(h)[:20]],
    io.StringIO: lambda h: [io.StringIO(s) for s in _text(h)[:20]],
    re.Pattern: lambda _: [re.compile(s) for s in ("", "a", "[a-z]+", "(a)|b")],
    pathlib.PurePath: lambda _: [pathlib.PurePath(s) for s in (".", "a", "a/b", "/a", "a.txt")],
}
MIXED = [0, 1, "", "a", None, 0.5, True, (), [1], {"a": 1}, -1]
LISTS = {list, abc.Sequence, abc.MutableSequence, abc.Collection, abc.Iterable, abc.Reversible, abc.Iterator, abc.Generator}
SETS = {set: set, frozenset: frozenset, abc.Set: frozenset, abc.MutableSet: set}
DICTS = {dict, abc.Mapping, abc.MutableMapping}


def values(tp: Any, h: Hints) -> list[Any]:
    """The simplest values of `tp`. A `Made` stands for an object with a history."""
    if isinstance(tp, typing.TypeVar):
        if tp.__constraints__:
            return _unique(_mix(*(values(c, h) for c in tp.__constraints__)))
        return values(tp.__bound__, h) if tp.__bound__ else [0, 1, 2]
    if isinstance(tp, typing.NewType):
        return values(tp.__supertype__, h)
    if isinstance(tp, typing.TypeAliasType):
        return values(tp.__value__, h)
    if tp in (Any, object, inspect.Parameter.empty):
        return list(MIXED)
    if tp is None:
        return [None]
    if isinstance(tp, Given):
        return list(tp.values)
    origin, args = typing.get_origin(tp), typing.get_args(tp)
    for simple in (tp, origin):
        if simple in SIMPLE:
            return SIMPLE[simple](h)
    if origin is typing.IO or tp is typing.IO:
        return SIMPLE[typing.BinaryIO if args == (bytes,) else typing.TextIO](h)
    if origin is typing.Annotated:
        given = [a for a in args[1:] if isinstance(a, Given)]
        return list(given[0].values) if given else values(args[0], h)
    if origin in (typing.Final, typing.ClassVar, typing.Required, typing.NotRequired):
        return values(args[0], h)
    if origin is typing.Literal:
        return list(args)
    if origin in (typing.Union, types.UnionType):
        return _unique(_mix(*(values(a, h) for a in args)))[: MOST * 2]
    kind = origin or tp
    if kind in LISTS:
        return _lists(values(args[0] if args else Any, h.deeper()))
    if kind is tuple:
        if not args or args[-1] is Ellipsis:
            return [tuple(v) for v in _lists(values(args[0] if args else Any, h.deeper()))]
        return [tuple(v) for v in itertools.islice(_grid([values(a, h.deeper()) for a in args if a != ()]), MOST)]
    if kind in SETS:
        lists = _lists([v for v in values(args[0] if args else Any, h.deeper()) if _hashable(v)], 2)
        return _unique([SETS[kind](v) for v in lists])
    if kind in DICTS:
        keys = [k for k in values(args[0] if args else str, h.deeper()) if _hashable(k)]
        items = values(args[1] if args else Any, h.deeper())
        few = [dict(zip(ks, vs, strict=True)) for ks in _lists(keys, 2) if len({repr(k) for k in ks}) == len(ks) for vs in _grid_few([items] * len(ks), 4)]
        return few[: MOST * 2]
    if kind is abc.Callable or kind is types.FunctionType:
        return _stand_ins(args, h)
    if kind is type:
        return [int, str]
    if isinstance(kind, type):
        return _objects(kind, h)
    raise NoValues(f"no values for the type {_name(tp)}")


class Given:
    """`Annotated[str, Given("a", "b")]`: try exactly these."""

    def __init__(self, *given: Any) -> None:
        self.values = given

    def __hash__(self) -> int:
        return id(self)


def _hashable(v: Any) -> bool:
    try:
        hash(v)
        return True
    except TypeError:
        return False


def _name(tp: Any) -> str:
    return getattr(tp, "__name__", None) or str(tp)


def _stand_ins(args: tuple[Any, ...], h: Hints) -> list[Any]:
    answer = args[-1] if args else Any
    origin = typing.get_origin(answer)
    waits = origin in (abc.Awaitable, abc.Coroutine)
    if waits:
        answer = typing.get_args(answer)[-1]
    answers = values(answer, h.deeper())[:4]
    answers = [a.make() if isinstance(a, Made) else a for a in answers]
    return [stand_in(a, waits=waits) for a in answers] + [stand_in(fails=True, waits=waits)]


def hints_of(fn: Any) -> dict[str, Any]:
    try:
        return typing.get_type_hints(fn, include_extras=True)
    except Exception:  # a name only imported for type checking
        return dict(getattr(fn, "__annotations__", {}))


def parameters(fn: Any, given: dict[str, Any], hints_from: Any = None) -> dict[str, tuple[inspect.Parameter, Any]]:
    """Each parameter, with the type to try for it."""
    hints = hints_of(hints_from or fn)
    out = {}
    for name, p in inspect.signature(fn).parameters.items():
        tp = given.get(name, hints.get(name, inspect.Parameter.empty))
        if tp is inspect.Parameter.empty and p.default not in (inspect.Parameter.empty, None):
            tp = type(p.default)
        out[name] = (p, tp)
    return out


def _objects(cls: type, h: Hints) -> list[Any]:
    if issubclass(cls, enum.Enum):
        return list(cls)
    if typing.is_typeddict(cls):
        hints = typing.get_type_hints(cls)
        optional = cls.__optional_keys__  # type: ignore[attr-defined]
        rows = [dict(zip(hints, row, strict=True)) for row in itertools.islice(_grid([values(t, h.deeper()) for t in hints.values()]), MOST)]
        return rows + [{k: v for k, v in rows[0].items() if k not in optional}] if optional else rows
    if inspect.isabstract(cls) or getattr(cls, "_is_protocol", False):
        real = [c for c in _below(cls) if not inspect.isabstract(c)]
        if not real or h.depth > 2:
            raise NoValues(f"{cls.__name__} is abstract, so name a real type with types()")
        return _unique(_mix(*(_some(c, h.deeper()) for c in real[:4])))[:MOST]
    out: list[Any] = []
    for make in itertools.islice(_ways_to_make(cls, h), MOST * 3):
        try:
            made = make.make()
        except Exception:
            made = Refused
        if made is not Refused and h.keeps(made):
            out.append(make)
        if len(out) >= MOST:
            break
    if not out:
        raise NoValues(f"couldn't make a {cls.__name__} that keeps its own promises")
    return out


def _below(cls: type) -> list[type]:
    try:
        direct: list[type] = cls.__subclasses__()
    except TypeError:  # `type` itself
        return []
    return [c for s in direct for c in (s, *_below(s))]


def _some(cls: type, h: Hints) -> list[Any]:
    try:
        return values(cls, h)
    except NoValues:
        return []


def _ways_to_make(cls: type, h: Hints) -> Iterator[Made]:
    made_by = {name for c in cls.__mro__[:-1] for name in vars(c)}
    if not made_by & {"__init__", "__new__"}:
        yield Made(cls, f"{cls.__name__}()")
        return
    try:
        ps = parameters(cls, {}, None if issubclass(cls, tuple) else inspect.getattr_static(cls, "__init__"))
    except (TypeError, ValueError) as error:
        raise NoValues(f"{cls.__name__} has no signature to read") from error
    names, pools = [], []
    for name, (p, tp) in ps.items():
        if p.kind in (p.VAR_POSITIONAL, p.VAR_KEYWORD):
            continue
        if tp is inspect.Parameter.empty and p.default is not p.empty:
            continue
        if tp is inspect.Parameter.empty:
            raise NoValues(f"{cls.__name__}({name}) has no type")
        names.append(p)
        pools.append(values(tp, h.deeper()))
    for row in _grid(pools):
        yield Made(functools.partial(_call, cls, names, row), f"{cls.__name__}({_args(names, row)})")


def _call(fn: Any, ps: list[inspect.Parameter], row: Any) -> Any:
    from .run import copy
    row = [fresh(v) if isinstance(v, Made) else copy(v) for v in row]
    return fn(*[v for p, v in zip(ps, row, strict=True) if p.kind is not p.KEYWORD_ONLY],
              **{p.name: v for p, v in zip(ps, row, strict=True) if p.kind is p.KEYWORD_ONLY})


def _args(ps: list[inspect.Parameter], row: Any) -> str:
    return ", ".join((f"{p.name}=" if p.kind is p.KEYWORD_ONLY else "") + show(v) for p, v in zip(ps, row, strict=True))


def fresh(value: Any) -> Any:
    """A value nobody else holds. Lists can hold objects with a history too."""
    from .run import copy
    if isinstance(value, Made):
        return value.make()
    if type(value) in (list, tuple, set, frozenset):
        return type(value)(fresh(v) for v in value)
    if type(value) is dict:
        return {k: fresh(v) for k, v in value.items()}
    return copy(value)


def show(value: Any) -> str:
    if isinstance(value, Made):
        return value.text
    if type(value) is list:
        return "[" + ", ".join(map(show, value)) + "]"
    if type(value) is tuple:
        return "(" + ", ".join(map(show, value)) + ("," if len(value) == 1 else "") + ")"
    if type(value) is dict:
        return "{" + ", ".join(f"{k!r}: {show(v)}" for k, v in value.items()) + "}"
    text = repr(getattr(value, "stand_in", value) if isinstance(value, types.FunctionType) else value)
    if " object at 0x" in text and (held := getattr(value, "__dict__", None)) is not None:
        text = f"{type(value).__name__}({', '.join(f'{k}={show(v)}' for k, v in held.items())})"
    return text if len(text) <= 200 else text[:200] + "..."


def _grid(pools: list[list[Any]]) -> Iterator[tuple[Any, ...]]:
    """All combinations, the simplest first: by how far down each list they reach."""
    if not pools:
        yield ()
        return
    if any(not p for p in pools):
        return
    def reach(total: int, i: int) -> Iterator[tuple[Any, ...]]:
        if i == len(pools) - 1:
            if total < len(pools[i]):
                yield (pools[i][total],)
            return
        rest = sum(len(p) - 1 for p in pools[i + 1 :])
        for j in range(max(0, total - rest), min(total, len(pools[i]) - 1) + 1):
            for tail in reach(total - j, i + 1):
                yield (pools[i][j], *tail)
    for total in range(sum(len(p) - 1 for p in pools) + 1):
        yield from reach(total, 0)


def _grid_few(pools: list[list[Any]], each: int) -> Iterator[tuple[Any, ...]]:
    return _grid([p[:each] for p in pools])


grid = _grid


def larger(tp: Any, h: Hints, rng: random.Random) -> Any:
    """One random value of `tp`, usually bigger than the small ones."""
    origin, args = typing.get_origin(tp), typing.get_args(tp)
    kind = origin or tp
    if tp is int and rng.random() < 0.7:
        return rng.choice([rng.randint(-20, 20), rng.randint(-1000, 1000), rng.randint(-(2**65), 2**65)] if rng.random() < 0.3 else [rng.randint(-20, 100)])
    if tp is float and rng.random() < 0.7:
        return rng.choice([rng.uniform(-10, 10), rng.uniform(-1e6, 1e6), float(rng.randint(-99, 99)), rng.uniform(0, 1)])
    if tp is str and rng.random() < 0.8:
        parts = [*h.words, "a", "b", "c", "A", " ", "1", "0", ".", "-", "_", "/", "é", "日", "\t"]
        return "".join(rng.choice(parts) for _ in range(rng.randint(1, 7)))
    if kind in LISTS and rng.random() < 0.8:
        return [larger(args[0] if args else Any, h, rng) for _ in range(rng.randint(2, 8))]
    if kind is tuple and args and args[-1] is not Ellipsis and args[0] != ():
        return tuple(larger(a, h, rng) for a in args)
    if kind in DICTS and args and rng.random() < 0.8:
        pairs = [(larger(args[0], h, rng), larger(args[1], h, rng)) for _ in range(rng.randint(1, 5))]
        return {k: v for k, v in pairs if _hashable(k)}
    if origin in (typing.Union, types.UnionType):
        return larger(rng.choice(args), h, rng)
    return rng.choice(values(tp, h))
