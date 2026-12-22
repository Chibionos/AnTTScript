"""`requires`: what every caller has to make true."""

from uphold import ensures, requires


@requires(lambda pages, at: 0 <= at < len(pages))
@ensures(a_real_page=lambda result, pages: result in pages)
def next_page(pages: list[str], at: int) -> str:
    return pages[min(at + 1, len(pages) - 1)]
