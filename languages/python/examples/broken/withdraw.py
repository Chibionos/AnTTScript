"""`raises`: the only exceptions that may come out, and when."""

from uphold import ensures, raises, requires


class NotEnough(Exception):
    pass


@requires(lambda balance, amount: balance >= 0 and amount > 0)
@raises(NotEnough, when=lambda balance, amount: amount > balance)
@ensures(adds_up=lambda result, balance, amount: result + amount == balance)
def withdraw(balance: int, amount: int) -> int:
    if amount >= balance:
        raise NotEnough(amount)
    return balance - amount
