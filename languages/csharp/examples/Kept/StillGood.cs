// Touches: what code uses besides its arguments. The clock counts.
using Uphold;
using static Uphold.Promise;

public static class Coupon
{
    public static bool StillGood(DateTime expires, DateTime now)
    {
        Touches(Effect.None);

        return now < expires;
    }
}
