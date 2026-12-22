// Ensures, with a name for each rule, so a report says which one broke.
using static Uphold.Promise;

public static class Bill
{
    public static int[] Split(int cents, int people)
    {
        Requires(cents >= 0 && people > 0);
        Ensures((int[] result) => result.Sum() == cents, "adds up");
        Ensures((int[] result) => result.Max() - result.Min() <= 1, "fair");

        return Enumerable.Repeat(cents / people, people).ToArray();
    }
}
