// Changes and Before: what a method changes on purpose, and how it was at the call.
using static Uphold.Promise;

public sealed class Row(string name, bool ticked)
{
    public string Name { get; } = name;
    public bool Ticked { get; set; } = ticked;
}

public static class Table
{
    public static int TickAll(List<Row> rows)
    {
        Changes(rows);
        Ensures((int _) => rows.Select(r => r.Ticked).Distinct().Count() <= 1, "all or none");
        Ensures((int _) => rows.Select(r => r.Name).SequenceEqual(Before(rows).Select(r => r.Name)), "only ticks");

        var tick = !rows.All(r => r.Ticked);
        foreach (var row in rows)
            row.Ticked = tick;
        return rows.Count;
    }
}
