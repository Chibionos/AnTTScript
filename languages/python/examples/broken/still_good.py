"""`touches`: what code uses besides its arguments. The clock counts."""

import time

from uphold import touches


@touches()
def still_good(expires: int) -> bool:
    return time.time() < expires
