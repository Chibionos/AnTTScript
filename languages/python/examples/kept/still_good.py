"""`touches`: what code uses besides its arguments. The clock counts."""

from uphold import ensures, touches


@touches()
@ensures(old_ones_go=lambda result, expires, now: result == (now < expires))
def still_good(expires: int, now: int) -> bool:
    return now < expires
