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

from .check import Found, Settings, _check_function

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


def strength(p: uphold.Promises, s: Settings | None = None) -> list[Change]:
    s = s or Settings(cases=3000, seconds=0.5, more=100)
    fn = inspect.unwrap(p.target)
    try:
        tree = ast.parse(textwrap.dedent(inspect.getsource(fn))).body[0]
    except (OSError, SyntaxError, TypeError):
        return []
    if not isinstance(tree, (ast.FunctionDef, ast.AsyncFunctionDef)) or fn.__closure__:
        return []
    tree.decorator_list = []
    start = fn.__code__.co_firstlineno
    out = []
    for line, what, changed in _changes(tree):
        space: dict[str, Any] = {}
        module = ast.fix_missing_locations(ast.Module([changed], []))  # type: ignore[list-item]
        exec(compile(module, fn.__code__.co_filename, "exec"), fn.__globals__, space)  # noqa: S102
        other = space[tree.name]
        other.__kwdefaults__, other.__defaults__ = fn.__kwdefaults__, fn.__defaults__
        found = Found(p.name, p.kind, "")
        try:
            _check_function(p, s, found, other)
        except Exception as error:  # the promises can't even be asked now
            out.append(Change(start + line - 1, what, type(error).__name__))
            continue
        out.append(Change(start + line - 1, what, found.broken[0].promise if found.broken else ""))
    return out


