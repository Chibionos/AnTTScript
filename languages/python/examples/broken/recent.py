"""`keeps` on a class with methods: every short run of calls is tried."""

from uphold import keeps


@keeps(
    never_too_many=lambda r: len(r.items) <= r.room,
    no_repeats=lambda r: len(set(r.items)) == len(r.items),
)
class Recent:
    """The last few files someone opened, the newest first."""

    def __init__(self, room: int) -> None:
        if room < 1:
            raise ValueError("room for at least one")
        self.room = room
        self.items: list[str] = []

    def open(self, name: str) -> None:
        if self.items and self.items[0] == name:
            return
        self.items.insert(0, name)
        del self.items[self.room :]

    def forget(self, name: str) -> None:
        self.items = [i for i in self.items if i != name]
