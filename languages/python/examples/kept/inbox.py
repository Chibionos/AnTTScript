"""`assume`: taken as true without a check, and shown in every report."""

from uphold import assume, ensures, requires


@requires(lambda sent_at: len(sent_at) > 0)
@assume("the server sends mail in order, the newest first", lambda sent_at: sent_at == sorted(sent_at, reverse=True))
@ensures(the_newest=lambda result, sent_at: result == max(sent_at))
def newest(sent_at: list[int]) -> int:
    return sent_at[0]
