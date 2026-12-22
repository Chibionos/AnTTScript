"""`decreases`: a number that shrinks on each turn, so the loop ends."""

from uphold import decreases, ensures, requires


@requires(lambda rows, size: rows >= 0 and size > 0)
@ensures(room_for_all=lambda result, rows, size: result * size >= rows)
def page_count(rows: int, size: int) -> int:
    pages = 0
    while rows > 0:
        decreases(rows)
        rows, pages = rows - rows // size, pages + 1
    return pages
