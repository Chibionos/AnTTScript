"""Would the promises notice if the code were wrong?

Changes one small thing in a function at a time, and runs its promises on the
result. A change that nothing notices shows what the promises leave open.
"""

from __future__ import annotations

import ast
import copy
import dataclasses
import inspect
import textwrap
from collections.abc import Iterator
from typing import Any

import uphold

from .check import KEPT, Settings, check

SWAP: dict[type, list[type]] = {
    ast.Lt: [ast.LtE], ast.LtE: [ast.Lt], ast.Gt: [ast.GtE], ast.GtE: [ast.Gt], ast.Eq: [ast.NotEq], ast.NotEq: [ast.Eq],
    ast.Add: [ast.Sub], ast.Sub: [ast.Add], ast.Mult: [ast.Add], ast.FloorDiv: [ast.Mult], ast.Div: [ast.Mult], ast.Mod: [ast.FloorDiv],
    ast.And: [ast.Or], ast.Or: [ast.And], ast.In: [ast.NotIn], ast.NotIn: [ast.In], ast.Is: [ast.IsNot], ast.IsNot: [ast.Is],
}


@dataclasses.dataclass
class Change:
    line: int
    what: str
    noticed: str  # the promise that broke, or ""


def _changes(tree: ast.FunctionDef | ast.AsyncFunctionDef) -> Iterator[tuple[int, str, ast.AST]]:
    """Copies of the function, each with one thing changed."""
    nodes = [n for part in tree.body for n in ast.walk(part)]
    for i, node in enumerate(nodes):
        def fresh(i: int = i) -> tuple[ast.AST, Any]:
            other = copy.deepcopy(tree)
            return other, [n for part in other.body for n in ast.walk(part)][i]
        line = getattr(node, "lineno", 0)
        if isinstance(node, ast.Compare):
            for k, op in enumerate(node.ops):
                for new in SWAP.get(type(op), []):
                    whole, spot = fresh()
                    spot.ops[k] = new()
                    yield line, f"{ast.unparse(node)}  ->  {ast.unparse(spot)}", whole
        elif isinstance(node, (ast.BinOp, ast.BoolOp, ast.AugAssign)):
            for new in SWAP.get(type(node.op), []):
                whole, spot = fresh()
                spot.op = new()
                yield line, f"{ast.unparse(node)}  ->  {ast.unparse(spot)}", whole
        elif isinstance(node, ast.Expr) and isinstance(node.value, ast.Call):
            whole, spot = fresh()
            spot.value = ast.Constant(None)
            yield line, f"{ast.unparse(node)}  ->  nothing", whole
        elif isinstance(node, ast.Constant) and type(node.value) is bool:
            whole, spot = fresh()
            spot.value = not spot.value
            yield line, f"{node.value}  ->  {not node.value}", whole
        elif isinstance(node, ast.Constant) and type(node.value) is int:
            whole, spot = fresh()
            spot.value += 1
            yield line, f"{node.value}  ->  {node.value + 1}", whole
        elif isinstance(node, ast.Return) and node.value is not None and not (isinstance(node.value, ast.Constant) and node.value.value is None):
            whole, spot = fresh()
            spot.value = ast.Constant(None)
            yield line, f"{ast.unparse(node)}  ->  return None", whole
        elif isinstance(node, ast.UnaryOp) and isinstance(node.op, ast.Not):
            whole, spot = fresh()
            spot.op, spot.operand = ast.Not(), ast.UnaryOp(ast.Not(), spot.operand)
            yield line, f"{ast.unparse(node)}  ->  {ast.unparse(node.operand)}", whole


def functions(promises: list[uphold.Promises]) -> list[Any]:
    """What to change: each function a promise is written on. Laws name nothing, so `--of` names more."""
    return list(dict.fromkeys(inspect.unwrap(uphold.function(p.target)) for p in promises if p.kind == "function"))


def strength(fn: Any, promises: list[uphold.Promises], s: Settings | None = None) -> list[Change]:
    """Every promise gets to notice, laws and classes too. Those that hold on the code as it is, that is."""
    s = s or Settings(cases=2000, seconds=0.3, more=50)
    try:
        tree = ast.parse(textwrap.dedent(inspect.getsource(fn))).body[0]
    except (OSError, SyntaxError, TypeError):
        return []
    if not isinstance(tree, (ast.FunctionDef, ast.AsyncFunctionDef)) or fn.__closure__:
        return []
    tree.decorator_list = []
    start, was = fn.__code__.co_firstlineno, fn.__code__
    first = [p for p in promises if inspect.unwrap(uphold.function(p.target)) is fn]
    if near := {p.where for p in first}:  # its own file's promises. With none on the function itself, all of them
        promises = [p for p in promises if p.where in near]
    others = [p for p in promises if p not in first]
    sound = [p for p in first + others if check(p, s).status == KEPT]
    out = []
    for line, what, changed in _changes(tree):
        space: dict[str, Any] = {}
        module = ast.fix_missing_locations(ast.Module([changed], []))  # type: ignore[list-item]
        exec(compile(module, was.co_filename, "exec"), dict(fn.__globals__), space)  # noqa: S102 the function's own code, changed a little
        try:
            fn.__code__ = space[tree.name].__code__  # in place, so that everything that calls it gets the change
            noticed = next((f"{p.name}: {f.broken[0].promise if f.broken else f.why}" for p in sound if (f := check(p, s)).status != KEPT), "")
        finally:
            fn.__code__ = was
        out.append(Change(start + line - 1, what, noticed))
    return out
