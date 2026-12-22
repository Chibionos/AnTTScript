// Requires: what every caller has to make true.
using static Uphold.Promise;

public static class Reader
{
    public static string NextPage(string[] pages, int at)
    {
        Requires(0 <= at && at < pages.Length);
        Ensures((string result) => pages.Contains(result), "a real page");

        return pages[Math.Min(at + 1, pages.Length - 1)];
    }
}
