"""`calls`: rules about the calls a function makes through its arguments."""

from collections.abc import Callable

from uphold import calls


@calls(at_most_three=lambda log: len(log) <= 3)
def retry(send: Callable[[str], bool], text: str) -> bool:
    for _ in range(3):
        if send(text):
            return True
    return send(text)
