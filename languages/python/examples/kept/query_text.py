"""`law`: true for all arguments. Here, what goes out comes back the same."""

from urllib.parse import quote_plus, unquote_plus

from uphold import law


def to_query(fields: dict[str, str]) -> str:
    return "&".join(f"{quote_plus(k)}={quote_plus(v)}" for k, v in fields.items())


def from_query(text: str) -> dict[str, str]:
    pairs = [p.split("=", 1) for p in text.split("&") if p]
    return {unquote_plus(k): unquote_plus(v) for k, v in pairs}


@law
def comes_back(fields: dict[str, str]) -> bool:
    return from_query(to_query(fields)) == fields
