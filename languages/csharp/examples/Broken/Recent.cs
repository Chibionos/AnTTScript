// Keeps on a type with methods: every short run of calls is tried.
using Uphold;

/// <summary>The last few files someone opened, the newest first.</summary>
public sealed class Recent
{
    private readonly List<string> _items = [];
    private readonly int _room;

    [Keeps] private bool NeverTooMany => _items.Count <= _room;
    [Keeps] private bool NoRepeats => _items.Distinct().Count() == _items.Count;

    public Recent(int room)
    {
        ArgumentOutOfRangeException.ThrowIfLessThan(room, 1);
        _room = room;
    }

    public void Open(string name)
    {
        if (_items.Count > 0 && _items[0] == name)
            return;
        _items.Insert(0, name);
        if (_items.Count > _room)
            _items.RemoveAt(_room);
    }

    public void Forget(string name) => _items.Remove(name);
}
