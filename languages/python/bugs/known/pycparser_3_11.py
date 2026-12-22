from typing import Annotated

from pycparser import c_generator, c_parser

from uphold import law
from uphold.values import Given


def shape(n):
    return (type(n).__name__, [(a, getattr(n, a)) for a in n.attr_names], [(k, shape(c)) for k, c in n.children()])


def back(text):
    a = c_parser.CParser().parse(text)
    return shape(c_parser.CParser().parse(c_generator.CGenerator().visit(a))) == shape(a), c_generator.CGenerator().visit(a)


@law
def fix11_an_empty_case_may_be_none(which: Annotated[str, Given("case 0:", "default:")]) -> bool:
    a = c_parser.CParser().parse("void f(int n) { switch (n) { " + which + " case 1: break; } }")
    a.ext[0].body.block_items[0].stmt.block_items[0].stmts = None
    return which[:4] in c_generator.CGenerator().visit(a)


@law
def fix13_every_type_may_stand_alone_in_a_struct(member: Annotated[str, Given("int", "_Atomic(int)", "struct { int a; }")]) -> bool:
    return back("struct s { " + member + "; };")[0]


@law
def fix14_a_definition_in_a_case_is_printed_once(where: Annotated[str, Given("case 0:", "default:")]) -> bool:
    return back("void f(int n) { switch (n) { " + where + " ; struct S { int x; } a, b; } }")[1].count("struct S\n") == 1
