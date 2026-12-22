"""`cancelled`: what an async function does once someone stops waiting for it."""

from collections.abc import Awaitable, Callable

from uphold import cancelled


@cancelled(says_nothing=lambda log: all(c.name != "say" for c in log))
async def save_note(send: Callable[[str], Awaitable[None]], say: Callable[[str], None], note: str) -> None:
    try:
        await send(note)
    finally:
        say("Saved")
