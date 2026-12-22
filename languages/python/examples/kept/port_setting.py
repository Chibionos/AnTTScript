"""`total`: it finishes and raises nothing, whatever it gets."""

from uphold import ensures, total


@total
@ensures(usable=lambda result: 1 <= result <= 65535)
def port_setting(text: str) -> int:
    try:
        port = int(text)
    except ValueError:
        return 8080
    return port if 1 <= port <= 65535 else 8080
