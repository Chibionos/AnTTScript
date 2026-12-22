// Keeps: what every value of a type keeps, however it was made or changed.
using Uphold;
using static Uphold.Promise;

public sealed record Booking(int Start, int End)
{
    [Keeps] private bool EndsAfterItStarts => Start < End;

    public Booking? Overlap(Booking other)
    {
        Ensures((Booking? result) => result is null || (result.Start >= Start && result.Start >= other.Start), "inside both");

        var (start, end) = (Math.Max(Start, other.Start), Math.Min(End, other.End));
        return start <= end ? new(start, end) : null;
    }
}
