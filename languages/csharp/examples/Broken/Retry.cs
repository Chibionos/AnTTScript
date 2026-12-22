// Calls: rules about the calls a method makes through its arguments.
using static Uphold.Promise;

public static class Retry
{
    public static bool Send(Func<string, bool> send, string text)
    {
        Calls(log => log.Count <= 3, "at most three");

        for (var i = 0; i < 3; i++)
            if (send(text))
                return true;
        return send(text);
    }
}
