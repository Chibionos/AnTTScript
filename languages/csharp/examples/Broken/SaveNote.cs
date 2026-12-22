// Cancelled: what an async method still does once someone cancels it.
using static Uphold.Promise;

public static class Notes
{
    public static async Task Save(Func<string, CancellationToken, Task> send, Action<string> say, string note, CancellationToken stop)
    {
        Cancelled(log => log.All(call => call.Name != "say"), "says nothing");

        await send(note, CancellationToken.None);
        say("Saved");
    }
}
