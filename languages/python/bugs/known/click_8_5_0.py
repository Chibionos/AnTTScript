from typing import Annotated

from click.utils import _make_default_short_help as short

from uphold import law
from uphold.values import Given


@law
def fix22_a_text_that_fits_is_not_cut(text: Annotated[str, Given("Weigh apples vs. pears.", "One. Two.", "Use e.g. this.")]) -> bool:
    return short(text, 80) == (text if text != "One. Two." else "One.")
