"""Promises where a team already looks: pytest, mypy and a SARIF file."""

import json
import pathlib
import subprocess
import sys

BROKEN = "from uphold import ensures\n\n\n@ensures(up=lambda result, x: result > x)\ndef f(x: int) -> int:\n    return x * 2\n"
KEPT = BROKEN.replace("x * 2", "x + 1")


def run(folder: pathlib.Path, *args: str) -> subprocess.CompletedProcess[str]:
    return subprocess.run([sys.executable, "-m", *args], cwd=folder, capture_output=True, text=True, check=False)


def shop(folder: pathlib.Path) -> None:
    (folder / "bad.py").write_text(BROKEN)
    (folder / "good.py").write_text(KEPT)
    (folder / "pyproject.toml").write_text('[tool.mypy]\nplugins = ["uphold.in_mypy"]\n\n[tool.pytest.ini_options]\nuphold = ["."]\n')


def test_pytest_shows_each_promise_as_a_test(tmp_path: pathlib.Path) -> None:
    shop(tmp_path)
    out = run(tmp_path, "pytest", "-q")
    assert out.returncode == 1
    assert "1 failed, 1 passed" in out.stdout
    assert "given f(0)" in out.stdout


def test_mypy_reports_the_line_and_the_case(tmp_path: pathlib.Path) -> None:
    shop(tmp_path)
    out = run(tmp_path, "mypy", "bad.py", "good.py")
    assert out.returncode == 1
    assert 'bad.py:4: error: f breaks "up": it returned 0. Given f(0)' in out.stdout
    assert "good.py" not in out.stdout


def test_sarif_and_the_exit_code(tmp_path: pathlib.Path) -> None:
    shop(tmp_path)
    out = run(tmp_path, "uphold", "check", "bad.py", "good.py", "--sarif", "r.sarif")
    assert out.returncode == 1
    results = json.loads((tmp_path / "r.sarif").read_text())["runs"][0]["results"]
    assert [r["kind"] for r in results] == ["fail", "pass"]
    assert results[0]["properties"]["given"] == "f(0)"
    assert results[0]["locations"][0]["physicalLocation"] == {"artifactLocation": {"uri": "bad.py"}, "region": {"startLine": 4}}


def test_all_checks_code_that_promises_nothing(tmp_path: pathlib.Path) -> None:
    (tmp_path / "old.py").write_text("def first(xs: list[int]) -> int:\n    return xs[0]\n")
    assert run(tmp_path, "uphold", "check", "old.py").returncode == 2
    out = run(tmp_path, "uphold", "check", "old.py", "--all")
    assert "given first([])" in out.stdout
