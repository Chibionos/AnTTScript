"""`lawful`: `==`, `hash` and `<` keep the laws that sets, dicts and sorting rely on."""

from uphold import lawful


@lawful(shown=lambda m: (m.cents, m.currency))
class Money:
    def __init__(self, cents: int, currency: str) -> None:
        self.cents, self.currency = cents, currency.upper()

    def __eq__(self, other: object) -> bool:
        return isinstance(other, Money) and (self.cents, self.currency) == (other.cents, other.currency)

    def __hash__(self) -> int:
        return hash((self.cents, self.currency))

    def __lt__(self, other: "Money") -> bool:
        return (self.currency, self.cents) < (other.currency, other.cents)
