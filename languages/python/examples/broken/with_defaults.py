"""Nothing to write: a function that says nothing about changing an argument may not change it."""

from uphold import ensures


@ensures(user_wins=lambda result, user: all(result[k] == v for k, v in user.items()))
def with_defaults(user: dict[str, int], defaults: dict[str, int]) -> dict[str, int]:
    defaults.update(user)
    return defaults
