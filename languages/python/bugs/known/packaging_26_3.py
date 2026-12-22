from typing import Annotated

from packaging import tags
from packaging.markers import InvalidMarker, Marker
from packaging.requirements import Requirement

from uphold import law
from uphold.values import Given


@law
def fix1_any_order_of_abis(order: Annotated[list, Given(["cp313t", "abi3"], ["abi3", "cp313t"], ["none", "cp313t"])]) -> bool:
    return tags._is_threaded_cpython(order)


@law
def fix4_blanks_do_not_matter(first: Annotated[str, Given("===a", ">=1", "==1.0")], second: Annotated[str, Given(">=1", "!=1.0")], gap: Annotated[str, Given("", " ")]) -> bool:
    return Requirement(f"x{first},{second[:2]}{gap}{second[2:]}").specifier == Requirement(f"x{first},{second}").specifier


@law
def fix5_deep_nesting_is_refused_or_read(depth: Annotated[int, Given(1, 10, 100, 2000)]) -> bool:
    try:
        Marker("(" * depth + "os_name=='a'" + ")" * depth)
    except InvalidMarker:
        pass
    return True
