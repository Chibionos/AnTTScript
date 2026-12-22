"""`about`: promises from outside, about code that has no types or that you don't want to touch."""

import re

from uphold import about


def slug(title):
    return re.sub(r"[^a-z0-9]+", "-", title.lower()).strip("-")


about(slug, title=str).total().ensures(
    safe_in_a_link=lambda result: re.fullmatch(r"[a-z0-9-]*", result),
    tidy=lambda result: "--" not in result and not result.startswith("-") and not result.endswith("-"),
)
