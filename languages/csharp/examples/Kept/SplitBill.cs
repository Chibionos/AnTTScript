// Ensures, with a name for each rule, so a report says which one broke.
using static Uphold.Promise;

public static class Bill
{
    public static int[] Split(int cents, int people)
    {
        Requires(cents >= 0 && people > 0);
        Ensures((int[] result) => result.Sum() == cents, "adds up");
        Ensures((int[] result) => result.Max() - result.Min() <= 1, "fair");

        var (each, left) = Math.DivRem(cents, people);
        var parts = new int[people];
        for (var i = 0; i < people; i++)
            parts[i] = i < left ? each + 1 : each;
        return parts;
    }
}
