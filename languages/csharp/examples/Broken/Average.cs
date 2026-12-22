// Nothing to write: an IEnumerable may be a query, and reading it twice runs it twice.
using static Uphold.Promise;

public static class Marks
{
    public static double? Average(IEnumerable<int> xs)
    {
        Ensures((double? result) => result is null || (xs.Min() <= result && result <= xs.Max()), "in range");

        return xs.Any() ? xs.Average() : null;
    }
}
