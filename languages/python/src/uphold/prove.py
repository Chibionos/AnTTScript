"""Asks CrossHair whether a promise holds for every input, not only the ones we tried.

CrossHair runs the function on symbolic values and asks the solver Z3 about each
path. "Proved" here means that it finished every path and found no way to break
the promise. That rests on CrossHair's model of Python, on Z3, and on the types
being right. Nothing re-checks the answer, as Rattle's small kernel would.
"""

from __future__ import annotations

import functools
import inspect
from types import SimpleNamespace
from typing import Any

import uphold

from .check import BROKEN, KEPT, Found, plan
from .run import ask
from .values import NoValues


class _Allowed(Exception):
    """The function raised something it may raise."""


class _Slip(Exception):
    """The function raised something it may not."""


def _ask(rule: uphold.Rule, have: Any) -> bool:
    return ask(rule, dict(have))


def prove(p: uphold.Promises, found: Found, seconds: float = 10.0) -> None:
    """Fills in `found.proof`. A counterexample from the solver is run again for real first."""
    try:
        from crosshair.condition_parser import POSTCONDITION, PRECONDITION, ConditionExpr, Conditions
        from crosshair.core import ConditionCheckable
        from crosshair.core_and_libs import NoTracing  # noqa: F401 loads the models of the standard library
        from crosshair.fnutil import FunctionInfo
        from crosshair.options import DEFAULT_OPTIONS, AnalysisOptionSet
        from crosshair.statespace import MessageType
    except ImportError:
        found.proof = "not tried: pip install crosshair-tool"
        return
    if found.status == BROKEN:
        return
    if p.kind not in ("function", "law") or p.calls or p.cancelled:
        found.proof = "not tried: the prover only takes functions and laws"
        return
    try:
        made = plan(p)
    except NoValues as why:
        found.proof = f"not tried: {why}"
        return
    fn = uphold.function(p.target)
    if inspect.iscoroutinefunction(fn) or inspect.isgeneratorfunction(fn):
        found.proof = "not tried: the prover doesn't take async functions or generators"
        return
    floats = _has_float(made.types)
    sig = inspect.Signature([q.replace(annotation=t) for q, t in zip(made.case.params, made.types, strict=True)])
    order = [q.name for q in made.case.params]

    def subject(*args: Any, **kwargs: Any) -> Any:
        have = dict(zip(order, args)) | kwargs
        try:
            return made.case._call(have)
        except Exception as error:
            broken = made.case._raised(error, have)
            raise _Slip(broken.message) if broken else _Allowed from error

    subject.__name__ = getattr(fn, "__name__", "subject")
    subject.__signature__ = sig  # type: ignore[attr-defined]
    file, line = found.file, found.line

    def pre(rule: uphold.Rule) -> Any:
        return ConditionExpr(PRECONDITION, functools.partial(_ask, rule), file, line, rule.name)

    def post(rule: uphold.Rule) -> Any:
        def test(have: Any) -> bool:
            now = dict(have)
            old = now.get("__old__")
            at_start = {n: getattr(old, n) if old is not None and hasattr(old, n) else now[n] for n in order}
            return ask(rule, {**at_start, "result": now["__return__"], "after": SimpleNamespace(**{n: now[n] for n in order}), "log": []})
        return ConditionExpr(POSTCONDITION, test, file, line, rule.name)

    rules = p.ensures or [uphold.Rule("doesn't crash", lambda: True)]
    if p.kind == "law":
        rules = [uphold.Rule("law", lambda result: result or result is None)]
    options = DEFAULT_OPTIONS.overlay(AnalysisOptionSet(per_condition_timeout=seconds, per_path_timeout=seconds / 4, report_all=True))
    verdicts = []
    for rule in rules:
        conditions = Conditions(subject, fn, [pre(r) for r in (*p.requires, *p.assumes)], [post(rule)], frozenset({_Allowed}), sig, None, [])
        try:
            verdicts += [(rule, m) for m in ConditionCheckable(FunctionInfo.from_fn(subject), options, conditions).analyze()]
        except Exception as error:  # the solver gave up in its own way
            found.proof = f"not proved: {type(error).__name__}"
            return
    bad = [(r, m) for r, m in verdicts if m.state in (MessageType.POST_FAIL, MessageType.POST_ERR, MessageType.EXEC_ERR)]
    if bad:
        found.proof = f'not proved: the solver breaks "{bad[0][0].name}": {bad[0][1].message}'
    elif not verdicts or any(m.state is not MessageType.CONFIRMED for _, m in verdicts):
        found.proof = "not proved: it couldn't finish every path"
    elif floats:
        found.proof = "not proved: it finished, but the solver treats floats as exact numbers"
    elif found.status == KEPT:
        found.proof = "proved"


def _has_float(tps: list[Any]) -> bool:
    return any("float" in str(t) or "complex" in str(t) for t in tps)


