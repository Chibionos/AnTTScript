namespace Uphold;

/// <summary>Where a promise was written, and what it said.</summary>
internal readonly record struct Site(string? Name, string Said, string File, int Line)
{
    public string Rule => Name ?? Said;
}

internal sealed class BrokenPromise(string promise, string message, string file, int line) : Exception(message)
{
    public string Promise => promise;
    public string File => file;
    public int Line => line;
}

/// <summary>What the checker hears while it runs a method. Nobody listens the rest of the time.</summary>
internal abstract class Watch
{
    private static readonly AsyncLocal<Watch?> Current = new();
    private static volatile bool s_anyone;

    public static Watch? Now => s_anyone ? Current.Value : null;

    public static void Listen(Watch? watch)
    {
        if (watch is not null) s_anyone = true;
        Current.Value = watch;
    }

    public abstract void Requires(bool rule, Site site);
    public abstract void Ensures(Func<object?, bool> rule, Delegate written, Site site);
    public abstract void Throws(Type? kind, bool when, Site site);
    public abstract void Changes(string argument, Site site);
    public abstract void Touches(Effect effects, Site site);
    public abstract void Calls(Func<IReadOnlyList<Call>, bool> rule, Site site);
    public abstract void Cancelled(Func<IReadOnlyList<Call>, bool> rule, Site site);
    public abstract void Assume(bool rule, Site site);
    public abstract void Todo(Site site);
    public abstract object? Before(string argument);
}
