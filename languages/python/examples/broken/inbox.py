"""`assume`: taken as true without a check, and shown in every report."""

from uphold import ensures, requires


@requires(lambda sent_at: len(sent_at) > 0)
@ensures(the_newest=lambda result, sent_at: result == max(sent_at))
def newest(sent_at: list[int]) -> int:
    return sent_at[0]
