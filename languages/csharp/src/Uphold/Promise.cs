using System.Diagnostics;
using System.Runtime.CompilerServices;

namespace Uphold;

/// <summary>What code uses besides its arguments.</summary>
[Flags]
public enum Effect
{
    /// <summary>Nothing at all.</summary>
    None = 0,
    /// <summary>Files and folders.</summary>
    Files = 1,
    /// <summary>The network.</summary>
    Network = 2,
    /// <summary>Other programs.</summary>
    Processes = 4,
    /// <summary>Environment variables and the console's input.</summary>
    Environment = 8,
    /// <summary>The time now.</summary>
    Clock = 16,
    /// <summary>Anything random.</summary>
    Chance = 32,
}

/// <summary>One call that a method made through its arguments.</summary>
public sealed record Call(string Name, IReadOnlyList<object?> Args);

/// <summary>
/// Promises, written as the first lines of a method. They're gone from a Release build, like
/// <see cref="Debug.Assert(bool)"/>, and in a Debug build they do nothing until a checker runs the method.
/// </summary>
public static class Promise
{
    /// <summary>What every caller makes true.</summary>
    [Conditional("DEBUG"), Conditional("UPHOLD")]
    public static void Requires(bool rule, string? name = null, [CallerArgumentExpression(nameof(rule))] string said = "",
        [CallerFilePath] string file = "", [CallerLineNumber] int line = 0) =>
        Watch.Now?.Requires(rule, new(name, said, file, line));

    /// <summary>What the method delivers. An argument is as it is at the end, and <see cref="Before{T}"/> gives it as it was.</summary>
    [Conditional("DEBUG"), Conditional("UPHOLD")]
    public static void Ensures<TResult>(Func<TResult, bool> rule, string? name = null, [CallerArgumentExpression(nameof(rule))] string said = "",
        [CallerFilePath] string file = "", [CallerLineNumber] int line = 0) =>
        Watch.Now?.Ensures(result => rule((TResult)result!), rule, new(name, said, file, line));

    /// <summary>What the method leaves behind, for one that returns nothing.</summary>
    [Conditional("DEBUG"), Conditional("UPHOLD")]
    public static void Ensures(Func<bool> rule, string? name = null, [CallerArgumentExpression(nameof(rule))] string said = "",
        [CallerFilePath] string file = "", [CallerLineNumber] int line = 0) =>
        Watch.Now?.Ensures(_ => rule(), rule, new(name, said, file, line));

    /// <summary>An exception that may come out, and only <paramref name="when"/> this holds at the call. List every kind.</summary>
    [Conditional("DEBUG"), Conditional("UPHOLD")]
    public static void Throws<TException>(bool when = true, [CallerArgumentExpression(nameof(when))] string said = "",
        [CallerFilePath] string file = "", [CallerLineNumber] int line = 0) where TException : Exception =>
        Watch.Now?.Throws(typeof(TException), when, new("throws", said, file, line));

    /// <summary>It finishes and throws nothing.</summary>
    [Conditional("DEBUG"), Conditional("UPHOLD")]
    public static void Total([CallerFilePath] string file = "", [CallerLineNumber] int line = 0) =>
        Watch.Now?.Throws(null, false, new("total", "", file, line));

    /// <summary>An argument that the method changes on purpose. It leaves all others alone.</summary>
    [Conditional("DEBUG"), Conditional("UPHOLD")]
    public static void Changes(object? argument, [CallerArgumentExpression(nameof(argument))] string said = "",
        [CallerFilePath] string file = "", [CallerLineNumber] int line = 0) =>
        Watch.Now?.Changes(said, new("changes", said, file, line));

    /// <summary>The only outside things it uses. <c>Touches(Effect.None)</c> means none at all.</summary>
    [Conditional("DEBUG"), Conditional("UPHOLD")]
    public static void Touches(Effect effects, [CallerFilePath] string file = "", [CallerLineNumber] int line = 0) =>
        Watch.Now?.Touches(effects, new("touches", "", file, line));

    /// <summary>A rule about the calls it makes through its arguments.</summary>
    [Conditional("DEBUG"), Conditional("UPHOLD")]
    public static void Calls(Func<IReadOnlyList<Call>, bool> rule, string? name = null, [CallerArgumentExpression(nameof(rule))] string said = "",
        [CallerFilePath] string file = "", [CallerLineNumber] int line = 0) =>
        Watch.Now?.Calls(rule, new(name, said, file, line));

    /// <summary>A rule about the calls an async method still makes once its token is cancelled.</summary>
    [Conditional("DEBUG"), Conditional("UPHOLD")]
    public static void Cancelled(Func<IReadOnlyList<Call>, bool> rule, string? name = null, [CallerArgumentExpression(nameof(rule))] string said = "",
        [CallerFilePath] string file = "", [CallerLineNumber] int line = 0) =>
        Watch.Now?.Cancelled(rule, new(name, said, file, line));

    /// <summary>Taken as true without a check, and listed in every report.</summary>
    [Conditional("DEBUG"), Conditional("UPHOLD")]
    public static void Assume(string reason, bool rule, [CallerFilePath] string file = "", [CallerLineNumber] int line = 0) =>
        Watch.Now?.Assume(rule, new(reason, reason, file, line));

    /// <summary>A promise nobody has written yet. It's reported, and it never passes.</summary>
    [Conditional("DEBUG"), Conditional("UPHOLD")]
    public static void Todo(string what, [CallerFilePath] string file = "", [CallerLineNumber] int line = 0) =>
        Watch.Now?.Todo(new(what, what, file, line));

    /// <summary>In a rule: a parameter, or <c>this</c>, as it was at the call.</summary>
    public static T Before<T>(T argument, [CallerArgumentExpression(nameof(argument))] string said = "") =>
        Watch.Now is { } now ? (T)now.Before(said)! : argument;
}

/// <summary>
/// A whole number, never below 0, that shrinks on every turn of a loop, so the loop ends.
/// Declare one before the loop with <c>Shrinks left = default;</c> and call <see cref="To"/> on each turn.
/// </summary>
public struct Shrinks
{
    private long? _last;

    /// <summary>What's left on this turn.</summary>
    [Conditional("DEBUG"), Conditional("UPHOLD")]
    public void To(long left, [CallerFilePath] string file = "", [CallerLineNumber] int line = 0)
    {
        if (Watch.Now is not null && (left < 0 || left >= _last))
            throw new BrokenPromise("shrinks", left < 0 ? $"it went below 0, to {left}" : $"it didn't go down: {_last}, then {left}", file, line);
        _last = left;
    }
}

/// <summary>On a private bool property of a type: every value of the type keeps this.</summary>
[AttributeUsage(AttributeTargets.Property)]
public sealed class KeepsAttribute : Attribute;

/// <summary>On a type: Equals, GetHashCode, the operators and CompareTo keep the laws that sets, dictionaries and sorting rely on.</summary>
[AttributeUsage(AttributeTargets.Class | AttributeTargets.Struct)]
public sealed class LawfulAttribute : Attribute
{
    /// <summary>Members that are equal too when two values are.</summary>
    public string[] Shows { get; set; } = [];
}

/// <summary>On a static method that returns bool: it's true for all arguments of its types.</summary>
[AttributeUsage(AttributeTargets.Method)]
public sealed class LawAttribute : Attribute;

/// <summary>On a static method that writes promises about code you don't want to touch, with <see cref="AboutCode"/>.</summary>
[AttributeUsage(AttributeTargets.Method)]
public sealed class PromisesAttribute : Attribute;

/// <summary>On a parameter: try exactly these.</summary>
[AttributeUsage(AttributeTargets.Parameter)]
public sealed class GivenAttribute(params object?[]? values) : Attribute
{
    /// <summary>The values.</summary>
    public object?[] Values { get; } = values ?? [null];
}

/// <summary>On a parameter: try exactly what this static member of the class holds.</summary>
[AttributeUsage(AttributeTargets.Parameter)]
public sealed class GivenFromAttribute(string member) : Attribute
{
    /// <summary>The name of a static field, property or method without parameters.</summary>
    public string Member { get; } = member;
}
