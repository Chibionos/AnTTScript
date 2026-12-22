// Nothing to write: an IEnumerable may be a query, and reading it twice runs it twice.
using static Uphold.Promise;

public static class Marks
{
    public static double? Average(IEnumerable<int> xs)
    {
        Ensures((double? result) => result is null || (xs.Min() <= result && result <= xs.Max()), "in range");

        var (total, count) = (0L, 0);
        foreach (var x in xs)
            (total, count) = (total + x, count + 1);
        return count == 0 ? null : (double)total / count;
    }
}
