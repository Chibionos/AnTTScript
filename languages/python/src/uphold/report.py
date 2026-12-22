"""One report, as text for people and as SARIF for GitHub and other tools."""

from __future__ import annotations

import os
from typing import Any

from .check import BROKEN, KEPT, UNCHECKED, Found
from .run import Broken


def text(found: list[Found], quiet: bool = False) -> str:
    lines = []
    for f in found:
        where = f"{_short(f.file)}:{f.line}"
        if f.status == BROKEN:
            lines.append(f"BROKEN       {f.name}  ({where})")
            for b in f.broken:
                lines += [f'  "{b.promise}": {b.message}', f"    given {b.given}" if b.given else ""]
                lines += [f"    also {given}" for given in b.also]
                if b.times > 3:
                    lines.append(f"    and {b.times - 3:,} more of the {f.cases:,} cases tried")
                if b.raised_at:
                    lines.append(f"    at {_short(b.raised_at[0])}:{b.raised_at[1]}")
        elif f.status == UNCHECKED:
            lines.append(f"NOT CHECKED  {f.name}  ({where})\n  {f.why}")
        elif not quiet:
            lines.append(f"{'proved' if f.proof == 'proved' else 'checked'}  {f.name}, {_cases(f)}")
            if f.why:
                lines.append(f"  {f.why}")
        if f.proof and f.proof != "proved" and (not quiet or f.status == BROKEN or "breaks" in f.proof):
            lines.append(f"  {f.proof}")
        lines += [f"  taken as true: {a}" for a in f.assumed]
    count = {s: sum(f.status == s for f in found) for s in (KEPT, BROKEN, UNCHECKED)}
    proved = sum(f.proof == "proved" for f in found)
    lines.append(f"\n{count[KEPT]} kept{f' ({proved} proved for every input)' if proved else ''}, {count[BROKEN]} broken, {count[UNCHECKED]} not checked")
    return "\n".join(line for line in lines if line)


def _cases(f: Found) -> str:
    cases = f"{f.cases:,} case{'' if f.cases == 1 else 's'}"
    return f"{cases}, every small one" if f.every else f"{cases}, a sample"


def _short(path: str) -> str:
    try:
        near = os.path.relpath(path)
    except ValueError:
        return path
    return path if near.startswith("../..") else near


def code(found: list[Found]) -> int:
    """0 when all was kept, 1 when something broke, 2 when something couldn't be checked."""
    statuses = {f.status for f in found}
    return 1 if BROKEN in statuses else 2 if UNCHECKED in statuses or not found else 0


def sarif(found: list[Found]) -> dict[str, Any]:
    """SARIF 2.1.0. Each result says what it rests on in `properties.basis`: proved, checked, not checked or assumed."""
    rules = sorted({b.promise for f in found for b in f.broken} | {p for f in found for p in f.promises} | {"not checked"})
    results = []
    for f in found:
        basis = {"line": f.line, "cases": f.cases, "every": f.every, "assumed": f.assumed, "kind": f.kind}
        if f.status == KEPT:
            results.append(_result(f, "kept", "pass", "none", f"{f.name} keeps its promises", {"basis": f.proof if f.proof == "proved" else "checked", **basis}))
        elif f.status == UNCHECKED:
            results.append(_result(f, "not checked", "notApplicable", "none", f"{f.name} wasn't checked: {f.why}", {"basis": "not checked", **basis}))
        for b in f.broken:
            results.append(_result(f, b.promise, "fail", "error", _say(f, b), {"basis": "a case that breaks it", "given": b.given, "also": b.also, "times": b.times, **basis}, b))
    return {
        "$schema": "https://json.schemastore.org/sarif-2.1.0.json",
        "version": "2.1.0",
        "runs": [{"tool": {"driver": {"name": "uphold", "rules": [{"id": r} for r in rules]}}, "results": results}],
    }


def _say(f: Found, b: Broken) -> str:
    return f'{f.name} breaks "{b.promise}": {b.message}.' + (f" Given {b.given}" if b.given else "")


def _result(f: Found, rule: str, kind: str, level: str, message: str, properties: dict[str, Any], b: Broken | None = None) -> dict[str, Any]:
    file, line = (b.raised_at if b and b.raised_at else (f.file, f.line))
    out: dict[str, Any] = {
        "ruleId": rule, "kind": kind, "level": level, "message": {"text": message}, "properties": properties,
        "locations": [{"physicalLocation": {"artifactLocation": {"uri": _short(file)}, "region": {"startLine": max(1, line)}},
                       "logicalLocations": [{"fullyQualifiedName": f.name}]}],
    }
    return out
