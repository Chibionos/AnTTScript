"""Tries to break every promise on small cases, then on a sample of larger ones."""

from __future__ import annotations

import dataclasses
import inspect
import itertools
import random
import sys
import time
import typing
from collections import abc
from collections.abc import Callable, Iterable, Iterator
from typing import Any

import uphold

from . import effects
from .run import Broken, Case, Skipped, Unanswerable, ask, shape
from .values import Given, Hints, Made, NoValues, fresh, grid, larger, parameters, read_code, show, values

KEPT, BROKEN, UNCHECKED = "kept", "broken", "not checked"


@dataclasses.dataclass
class Settings:
    cases: int = 5_000  # small cases for one function
    seconds: float = 10.0  # a stop for slow code. Counting cases gives the same answer on every machine, and time doesn't
    more: int = 500  # larger cases, picked by a fixed seed


@dataclasses.dataclass
class Found:
    """What came out for one function, law or class."""

    name: str
    kind: str
    status: str
    file: str = ""
    line: int = 0
    promises: list[str] = dataclasses.field(default_factory=list)
    cases: int = 0
    every: bool = False  # every small case, not a sample
    broken: list[Broken] = dataclasses.field(default_factory=list)
    why: str = ""  # why it wasn't checked
    assumed: list[str] = dataclasses.field(default_factory=list)
    proof: str = ""  # "proved", or why not. Empty when nobody asked

    @property
    def ok(self) -> bool:
        return self.status == KEPT


def _place(p: uphold.Promises) -> tuple[str, int]:
    module = sys.modules.get(p.where)
    return str(getattr(module, "__file__", "") or ""), p.line


def kept_rule(value: Any) -> str | None:
    """The first `keeps` rule that a value breaks. Looks one level into lists and dicts."""
    inner: Iterable[Any] = ()
    if isinstance(value, (list, tuple, set, frozenset)):
        inner = itertools.islice(value, 50)
    elif isinstance(value, dict):
        inner = itertools.islice(value.values(), 50)
    for v in (value, *inner):
        for p in _keepers(type(v)):
            for rule in p.ensures:
                if not _holds(rule, v):
                    return rule.name
    return None


def _holds(rule: uphold.Rule, value: Any) -> bool:
    name = next(iter(inspect.signature(rule.test).parameters))
    return ask(rule, {name: value})


def _keepers(cls: type) -> list[uphold.Promises]:
    return [p for p in uphold.REGISTRY if p.kind == "keeps" and p.target in cls.__mro__]


def names(p: uphold.Promises) -> list[str]:
    said = [r.name for r in (*p.requires, *p.ensures, *p.calls, *p.cancelled)]
    if p.raises is not None:
        said.append("raises" if p.raises else "total")
    if p.touches is not None:
        said.append("touches")
    return said


def _owner(p: uphold.Promises) -> type | None:
    """The class a method belongs to."""
    fn = uphold.function(p.target)
    path = getattr(fn, "__qualname__", "").split(".")[:-1]
    if not path or "<locals>" in path:
        return None
    place: Any = sys.modules.get(fn.__module__)
    for part in path:
        place = getattr(place, part, None)
    return place if isinstance(place, type) else None


@dataclasses.dataclass
class Plan:
    """A function with values for each argument."""

    case: Case
    hints: Hints
    types: list[Any]
    pools: list[list[Any]]
    once: set[str]  # arguments that can be read only once


def plan(p: uphold.Promises) -> Plan:
    fn = uphold.function(p.target)
    hints = read_code(fn)
    for rule in (*p.requires, *p.ensures):
        more = read_code(rule.test, 0)
        hints.numbers += [n for n in more.numbers if n not in hints.numbers]
        hints.words += [w for w in more.words if w not in hints.words]
    hints.keeps = lambda v: kept_rule(v) is None
    params, tps, pools, hidden, once = [], [], [], set(), set()
    for i, (name, (q, tp)) in enumerate(parameters(fn, p.types).items()):
        if i == 0 and tp is inspect.Parameter.empty and (owner := _owner(p)):
            if inspect.ismethod(fn):  # a class method, already bound
                continue
            tp = owner
        if q.kind is q.VAR_KEYWORD:
            continue
        if tp is inspect.Parameter.empty:
            if q.default is not q.empty:
                continue  # its default is what gets tried
            raise NoValues(f"{name} has no type, so name one with types({name}=...)")
        if q.kind is q.VAR_POSITIONAL:
            tp = list[tp]  # type: ignore[valid-type]
        if i == 0 and name == "self" and p.kind == "function":
            hidden.add(name)
        if (typing.get_origin(tp) or tp) in (abc.Iterator, abc.Generator):
            hidden.add(name)
            once.add(name)
            pool = [iter(v) for v in values(tp, hints)]
        else:
            pool = values(tp, hints)
        params.append(q)
        tps.append(tp)
        pools.append(pool)
    skipped = [n for n in inspect.signature(fn).parameters if n not in {q.name for q in params}]
    if skipped and any(q.kind is q.POSITIONAL_ONLY for q in params[1:]):
        raise NoValues(f"no type for {skipped[0]}")
    if skipped:  # pass by name after a gap
        order = list(inspect.signature(fn).parameters)
        gap = order.index(skipped[0])
        params = [q.replace(kind=q.KEYWORD_ONLY) if order.index(q.name) > gap and q.kind is q.POSITIONAL_OR_KEYWORD else q for q in params]
    return Plan(Case(p, params, kept_rule, hidden=frozenset(hidden)), hints, tps, pools, once)


def rows(made: Plan, s: Settings, p: uphold.Promises) -> Iterator[tuple[tuple[Any, ...], bool]]:
    """Each row of arguments, and whether it's one of the small ones."""
    for row in itertools.islice(grid(made.pools), s.cases):
        yield row, True
    rng = random.Random(p.name)
    open_ended = any(not _listed(t) for t in made.types)  # with every input listed, there's nothing larger to try
    for _ in range(s.more if open_ended else 0):
        yield tuple(iter(larger(t, made.hints, rng)) if q.name in made.once else larger(t, made.hints, rng) for q, t in zip(made.case.params, made.types, strict=True)), False


def _listed(tp: Any) -> bool:
    return isinstance(tp, Given) or tp is bool or any(isinstance(a, Given) for a in typing.get_args(tp)[1:] if typing.get_origin(tp) is typing.Annotated)


def _size(pools: list[list[Any]]) -> int:
    n = 1
    for pool in pools:
        n *= len(pool)
    return n


def _twins(made: Plan, row: tuple[Any, ...], result: Any) -> Broken | None:
    """An `Iterable` can be read once, and a `Sequence` can be a tuple. Code that says it takes them has to cope."""
    for i, tp in enumerate(made.types):
        kind = typing.get_origin(tp) or tp
        if kind not in (abc.Iterable, abc.Sequence, abc.Collection) or not isinstance(row[i], list):
            continue
        name, say = made.case.params[i].name, "a generator" if kind is abc.Iterable else "a tuple"
        other = (*row[:i], iter(fresh(row[i])) if kind is abc.Iterable else tuple(fresh(row[i])), *row[i + 1 :])
        how, got = made.case.answer(other)
        given = made.case.text(row)
        if how == "raised" and isinstance(got, (TypeError, AttributeError)):
            return Broken("takes what it says", f"with {say} for {name}, it raised {type(got).__name__}: {got}", given)
        if how == "returned" and kind is abc.Iterable:
            a, b = shape(result), shape(got)
            if a != b and "iterator" not in f"{a}{b}":
                return Broken("takes what it says", f"with {say} for {name}, it returned {show(got)} instead of {show(result)}", given)
    return None


def check(p: uphold.Promises, s: Settings | None = None) -> Found:
    s = s or Settings()
    file, line = _place(p)
    found = Found(p.name, p.kind, UNCHECKED, file, line, names(p), assumed=[r.name for r in p.assumes])
    try:
        with effects.tidy():
            {"keeps": _check_keeps, "lawful": _check_laws}.get(p.kind, _check_function)(p, s, found)
    except NoValues as why:
        found.why = str(why)
    except NotImplementedError as why:
        found.why = "a promise is still to do" if "uphold.todo" in str(why) else str(why)
    except Unanswerable as why:
        found.why = f"a promise can't be asked: {why}"
    except Exception as error:  # one odd promise mustn't cost the report on all the others
        found.status, found.broken, found.why = UNCHECKED, [], f"the checker tripped over it, {type(error).__name__}: {error}"
    if found.broken:
        found.status = BROKEN
    return found


def _check_function(p: uphold.Promises, s: Settings, found: Found) -> None:
    made = plan(p)
    end, skipped, cant = time.monotonic() + s.seconds, 0, ""
    small_left = _size(made.pools) > s.cases
    if p.touches is not None:
        for kind, path, at in effects.read(p.target):
            if kind not in p.touches:
                found.broken.append(Broken("touches", f"it uses {path} (line {at}), and doesn't say {kind!r}", raised_at=(found.file, at)))
                break
    twins = 0
    after_first = None
    for row, small in rows(made, s, p):
        if time.monotonic() > end or (after_first is not None and found.cases > after_first + 300):
            small_left = small_left or small
            break
        got = made.case.try_it(row, small=small)
        if isinstance(got, Skipped):
            skipped += 1
            cant = cant or got.why
            small_left = small_left or bool(got.why)
            continue
        found.cases += 1
        if got is None and p.kind == "function" and twins < 200:
            twins += 1
            got = _twins(made, row, made.case.last)
        if got is None and p.cancelled:
            got = _cancel_everywhere(made, row)
        first = next((b for b in found.broken if got and b.promise == got.promise), None)
        if got and first:
            first.times += 1
            if len(first.also) < 2 and got.given not in (first.given, *first.also):
                first.also.append(got.given)
        elif got:
            found.broken.append(got)
            after_first = after_first if after_first is not None else found.cases
    found.every = not small_left
    if not found.cases:
        found.why = cant or "no case we tried is allowed by requires"
        return
    if cant and not found.broken:
        found.why = f"some cases couldn't be tried: {cant}"
        if found.cases < skipped:
            return
    found.status = KEPT


def _cancel_everywhere(made: Plan, row: tuple[Any, ...]) -> Broken | None:
    for at in range(20):
        got = made.case.try_it(row, cancel_at=at)
        if isinstance(got, Broken):
            return got
        if isinstance(got, Skipped):
            break
    return None


def _check_keeps(p: uphold.Promises, s: Settings, found: Found) -> None:
    """Every value the class agrees to make, and every short run of its public methods."""
    cls = p.target
    found.promises = [r.name for r in p.ensures]
    hints = read_code(cls.__init__)
    checks_itself = not dataclasses.is_dataclass(cls) or hasattr(cls, "__post_init__")
    starts = values(cls, hints)
    end = time.monotonic() + s.seconds
    if dataclasses.is_dataclass(cls) and not checks_itself:
        starts = [m for m in starts if kept_rule(m.make()) is None]
    methods = []
    for name, m in inspect.getmembers(cls, inspect.isfunction):
        if name.startswith("_") or name not in {n for c in cls.__mro__[:-1] for n in vars(c)}:
            continue
        try:
            ps = list(parameters(m, {}).items())[1:]
            pools = [values(tp, read_code(m))[:6] for _, (q, tp) in ps if tp is not inspect.Parameter.empty]
        except NoValues:
            continue
        if len(pools) == len(ps) and not inspect.iscoroutinefunction(m):
            methods.append((name, [q for _, (q, _) in ps], pools))
    seen: set[str] = set()
    queue: list[tuple[Made, int]] = [(m, 0) for m in starts[:40]]
    for made, deep in queue:
        if time.monotonic() > end or found.cases >= s.cases:
            break
        value = made.make()
        found.cases += 1
        for rule in p.ensures:
            if not _holds(rule, value):
                found.broken.append(Broken(rule.name, f"it is now {show(value)}", made.text))
                return
        if deep == 3:
            continue
        for name, qs, pools in methods:
            for row in itertools.islice(grid(pools), 8):
                if not _allowed(getattr(cls, name), made, qs, row):
                    continue
                nxt = _then(made, name, row)
                try:
                    key = f"{shape(nxt.make())}"
                except effects.CantTry:
                    continue
                if key not in seen:
                    seen.add(key)
                    queue.append((nxt, deep + 1))
    found.every = False
    found.status = KEPT


def _allowed(method: Any, made: Made, qs: list[inspect.Parameter], row: tuple[Any, ...]) -> bool:
    have = {"self": made.make(), **{q.name: fresh(v) for q, v in zip(qs, row, strict=True)}}
    return all(ask(r, have) for p in uphold.REGISTRY if p.target is method and p.kind == "function" for r in p.requires)


def _then(made: Made, name: str, row: tuple[Any, ...]) -> Made:
    def make() -> Any:
        value = made.make()
        with effects.watch(None):
            try:
                back = getattr(value, name)(*map(fresh, row))
            except Exception:  # it said no, and has to be sound all the same
                back = None
        return back if type(back) is type(value) else value
    return Made(make, f"{made.text}.{name}({', '.join(map(show, row))})")


def _check_laws(p: uphold.Promises, s: Settings, found: Found) -> None:
    cls = p.target
    pool = values(cls, dataclasses.replace(read_code(cls.__init__), keeps=lambda v: kept_rule(v) is None))[:24]
    has_order = "__lt__" in {n for c in cls.__mro__[:-1] for n in vars(c)}
    has_hash = cls.__hash__ is not None
    found.promises = ["equality", *(["hash"] if has_hash else []), *(["order"] if has_order else []), *(["shown"] if p.shown else [])]
    end = time.monotonic() + s.seconds
    every = True

    def say(name: str, message: str | None, *made: Any) -> None:
        found.cases += 1
        if message and all(b.promise != name for b in found.broken):
            found.broken.append(Broken(name, message, ", ".join(map(show, made))))

    def test(name: str, law: Callable[..., str | None], *of: tuple[Any, Any]) -> None:
        try:
            message = law(*(value for _, value in of))
        except Exception as error:
            message = f"it raised {type(error).__name__}: {error}"
        say(name, message, *(made for made, _ in of))

    def alike(a: Any, b: Any) -> str | None:
        if p.shown and a == b and p.shown(a) != p.shown(b):
            return "they are equal, and look different"
        return None

    objects = [(m, fresh(m)) for m in pool]
    for one in objects:
        say("equality", None if one[1] == fresh(one[0]) else "it doesn't equal itself, made the same way twice", one[0])
    for two in itertools.product(objects, repeat=2):
        test("equality", _same_both_ways, *two)
        test("shown", alike, *two)
        if has_hash:
            test("hash", _same_hash, *two)
        if has_order:
            test("order", _one_first, *two)
    for three in itertools.product(objects, repeat=3):
        if time.monotonic() > end:
            every = False
            break
        test("equality", _equal_in_chains, *three)
        if has_order:
            test("order", _first_in_chains, *three)
    found.every = every
    found.status = KEPT


def _same_both_ways(a: Any, b: Any) -> str | None:
    return "a == b and b == a disagree" if (a == b) != (b == a) else None


def _same_hash(a: Any, b: Any) -> str | None:
    return "they are equal, and their hashes differ" if a == b and hash(a) != hash(b) else None


def _one_first(a: Any, b: Any) -> str | None:
    if a < b and a == b:
        return "they are equal, and one comes first"
    return "each comes before the other" if a < b and b < a else None  # noqa: PLR1716 `<` is what's being tested


def _equal_in_chains(a: Any, b: Any, c: Any) -> str | None:
    return "the first equals the second, the second the third, and the first not the third" if a == b and b == c and not a == c else None  # noqa: SIM201


def _first_in_chains(a: Any, b: Any, c: Any) -> str | None:
    return "first < second < third, and not first < third" if a < b and b < c and not a < c else None
