import tomllib
from typing import Annotated

import tomlkit
from tomlkit.parser import Parser

from uphold import law
from uphold.values import Given


@law
def fix36_39_reads_what_the_standard_library_reads_and_writes_it_back(text: Annotated[str, Given("[a]\nb.c = 1\nb.d = 2\n[x]\ny = 1\n[a.b.e]\nf = 3\n")]) -> bool:
    d = tomlkit.parse(text)
    return d.unwrap() == tomllib.loads(text) and d.as_string() == text


@law
def fix39_order_is_kept(text: Annotated[str, Given("[t.p]\nn = 1\n[[q]]\nn = 2\n[t.o]\na = 3\n")]) -> bool:
    return tomlkit.parse(text).as_string() == text


@law
def fix37_deepest_key_it_allows(more: Annotated[str, Given("", "a.b = 2\n")]) -> bool:
    return tomlkit.parse(".".join(["a"] * Parser.MAX_NESTING_DEPTH) + " = 1\n" + more) is not None
