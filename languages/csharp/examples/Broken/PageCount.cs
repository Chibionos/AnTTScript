// Shrinks: a number that gets smaller on each turn, so the loop ends.
using Uphold;
using static Uphold.Promise;

public static class Pages
{
    public static int Count(int rows, int size)
    {
        Requires(rows >= 0 && size > 0);
        Ensures((int result) => (long)result * size >= Before(rows), "room for all");

        var pages = 0;
        for (Shrinks left = default; rows > 0; pages++)
        {
            left.To(rows);
            rows -= rows / size;
        }
        return pages;
    }
}
