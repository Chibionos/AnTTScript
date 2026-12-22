// Assume: taken as true without a check, and shown in every report.
using static Uphold.Promise;

public static class Inbox
{
    public static int Newest(IReadOnlyList<int> sentAt)
    {
        Requires(sentAt.Count > 0);
        Assume("the server sends mail in order, the newest first", sentAt.SequenceEqual(sentAt.OrderDescending()));
        Ensures((int result) => result == sentAt.Max(), "the newest");

        return sentAt[0];
    }
}
