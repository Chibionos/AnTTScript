"""`ensures`, one name for each rule, so a report says which one broke."""

from uphold import ensures, requires


@requires(lambda cents, people: cents >= 0 and people > 0)
@ensures(
    adds_up=lambda result, cents: sum(result) == cents,
    fair=lambda result: max(result) - min(result) <= 1,
)
def split_bill(cents: int, people: int) -> list[int]:
    each, left = divmod(cents, people)
    return [each + (i < left) for i in range(people)]
