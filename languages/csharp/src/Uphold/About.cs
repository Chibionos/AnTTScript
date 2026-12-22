using System.Runtime.CompilerServices;

namespace Uphold;

/// <summary>What stands in for the result of a method that returns nothing.</summary>
public readonly struct Nothing;

/// <summary>One rule from outside, as it was written.</summary>
internal sealed record Rule(Delegate Test, Site Site);

/// <summary>Promises about code you don't want to touch.</summary>
public abstract class About
{
    internal static readonly List<About> Written = [];

    internal About(Delegate? target, string said, string file, int line)
    {
        (Target, Said, File, Line) = (target, said, file, line);
        lock (Written) Written.Add(this);
    }

    internal Delegate? Target { get; }
    internal string Said { get; }
    internal string File { get; }
    internal int Line { get; }
    internal List<Rule> Requirements { get; } = [];
    internal List<Rule> Deliveries { get; } = [];
    internal List<Rule> CallRules { get; } = [];
    internal List<(Type Kind, Rule? When)>? Exceptions { get; set; }
    internal HashSet<string> Changed { get; } = [];
    internal Effect? Effects { get; set; }
}

/// <summary>The promises that don't depend on how many arguments there are.</summary>
public abstract class About<TSelf> : About where TSelf : About<TSelf>
{
    internal About(Delegate? target, string said, string file, int line) : base(target, said, file, line) { }

    /// <summary>It finishes and throws nothing.</summary>
    public TSelf Total() { Exceptions ??= []; return (TSelf)this; }

    /// <summary>An exception that may come out. List every kind.</summary>
    public TSelf Throws<TException>() where TException : Exception { (Exceptions ??= []).Add((typeof(TException), null)); return (TSelf)this; }

    /// <summary>The arguments it changes on purpose, by the names you gave them.</summary>
    public TSelf Changes(params string[] arguments) { Changed.UnionWith(arguments); return (TSelf)this; }

    /// <summary>The only outside things it uses.</summary>
    public TSelf Touches(Effect effects) { Effects = effects; return (TSelf)this; }

    /// <summary>A rule about the calls it makes through its arguments.</summary>
    public TSelf Calls(Func<IReadOnlyList<Call>, bool> rule, string? name = null, [CallerArgumentExpression(nameof(rule))] string said = "",
        [CallerFilePath] string file = "", [CallerLineNumber] int line = 0) { CallRules.Add(new(rule, new(name, said, file, line))); return (TSelf)this; }
}

/// <summary>Promises about every value of a type.</summary>
public sealed class AboutEvery<T> : About<AboutEvery<T>>
{
    internal AboutEvery(string file, int line) : base(null, typeof(T).Name, file, line) { }
    internal bool IsLawful { get; private set; }

    /// <summary>What every value keeps, from its creation on and after each public method.</summary>
    public AboutEvery<T> Keeps(Func<T, bool> rule, string? name = null, [CallerArgumentExpression(nameof(rule))] string said = "",
        [CallerFilePath] string file = "", [CallerLineNumber] int line = 0) { Deliveries.Add(new(rule, new(name, said, file, line))); return this; }

    /// <summary>Equals, GetHashCode, the operators and CompareTo keep their laws.</summary>
    public AboutEvery<T> Lawful() { IsLawful = true; return this; }
}

/// <summary>Promises about one method. A rule gets the arguments, then the result.</summary>
public sealed class AboutMethod<TResult> : About<AboutMethod<TResult>>
{
    internal AboutMethod(Delegate target, string said, string file, int line) : base(target, said, file, line) { }

    /// <summary>What it delivers.</summary>
    public AboutMethod<TResult> Ensures(Func<TResult, bool> rule, string? name = null, [CallerArgumentExpression(nameof(rule))] string said = "",
        [CallerFilePath] string file = "", [CallerLineNumber] int line = 0) { Deliveries.Add(new(rule, new(name, said, file, line))); return this; }
}

/// <summary>Promises about one method. A rule gets the arguments, then the result.</summary>
public sealed class AboutMethod<T1, TResult> : About<AboutMethod<T1, TResult>>
{
    internal AboutMethod(Delegate target, string said, string file, int line) : base(target, said, file, line) { }

    /// <summary>What every caller makes true.</summary>
    public AboutMethod<T1, TResult> Requires(Func<T1, bool> rule, string? name = null, [CallerArgumentExpression(nameof(rule))] string said = "",
        [CallerFilePath] string file = "", [CallerLineNumber] int line = 0) { Requirements.Add(new(rule, new(name, said, file, line))); return this; }

    /// <summary>An exception that may come out, and only when this holds at the call.</summary>
    public AboutMethod<T1, TResult> Throws<TException>(Func<T1, bool> rule, [CallerArgumentExpression(nameof(rule))] string said = "",
        [CallerFilePath] string file = "", [CallerLineNumber] int line = 0) where TException : Exception
    { (Exceptions ??= []).Add((typeof(TException), new(rule, new("throws", said, file, line)))); return this; }

    /// <summary>What it delivers.</summary>
    public AboutMethod<T1, TResult> Ensures(Func<T1, TResult, bool> rule, string? name = null, [CallerArgumentExpression(nameof(rule))] string said = "",
        [CallerFilePath] string file = "", [CallerLineNumber] int line = 0) { Deliveries.Add(new(rule, new(name, said, file, line))); return this; }
}

/// <summary>Promises about one method. A rule gets the arguments, then the result.</summary>
public sealed class AboutMethod<T1, T2, TResult> : About<AboutMethod<T1, T2, TResult>>
{
    internal AboutMethod(Delegate target, string said, string file, int line) : base(target, said, file, line) { }

    /// <summary>What every caller makes true.</summary>
    public AboutMethod<T1, T2, TResult> Requires(Func<T1, T2, bool> rule, string? name = null, [CallerArgumentExpression(nameof(rule))] string said = "",
        [CallerFilePath] string file = "", [CallerLineNumber] int line = 0) { Requirements.Add(new(rule, new(name, said, file, line))); return this; }

    /// <summary>An exception that may come out, and only when this holds at the call.</summary>
    public AboutMethod<T1, T2, TResult> Throws<TException>(Func<T1, T2, bool> rule, [CallerArgumentExpression(nameof(rule))] string said = "",
        [CallerFilePath] string file = "", [CallerLineNumber] int line = 0) where TException : Exception
    { (Exceptions ??= []).Add((typeof(TException), new(rule, new("throws", said, file, line)))); return this; }

    /// <summary>What it delivers.</summary>
    public AboutMethod<T1, T2, TResult> Ensures(Func<T1, T2, TResult, bool> rule, string? name = null, [CallerArgumentExpression(nameof(rule))] string said = "",
        [CallerFilePath] string file = "", [CallerLineNumber] int line = 0) { Deliveries.Add(new(rule, new(name, said, file, line))); return this; }
}

/// <summary>Promises about one method. A rule gets the arguments, then the result.</summary>
public sealed class AboutMethod<T1, T2, T3, TResult> : About<AboutMethod<T1, T2, T3, TResult>>
{
    internal AboutMethod(Delegate target, string said, string file, int line) : base(target, said, file, line) { }

    /// <summary>What every caller makes true.</summary>
    public AboutMethod<T1, T2, T3, TResult> Requires(Func<T1, T2, T3, bool> rule, string? name = null, [CallerArgumentExpression(nameof(rule))] string said = "",
        [CallerFilePath] string file = "", [CallerLineNumber] int line = 0) { Requirements.Add(new(rule, new(name, said, file, line))); return this; }

    /// <summary>An exception that may come out, and only when this holds at the call.</summary>
    public AboutMethod<T1, T2, T3, TResult> Throws<TException>(Func<T1, T2, T3, bool> rule, [CallerArgumentExpression(nameof(rule))] string said = "",
        [CallerFilePath] string file = "", [CallerLineNumber] int line = 0) where TException : Exception
    { (Exceptions ??= []).Add((typeof(TException), new(rule, new("throws", said, file, line)))); return this; }

    /// <summary>What it delivers.</summary>
    public AboutMethod<T1, T2, T3, TResult> Ensures(Func<T1, T2, T3, TResult, bool> rule, string? name = null, [CallerArgumentExpression(nameof(rule))] string said = "",
        [CallerFilePath] string file = "", [CallerLineNumber] int line = 0) { Deliveries.Add(new(rule, new(name, said, file, line))); return this; }
}

/// <summary>Promises about one method. A rule gets the arguments, then the result.</summary>
public sealed class AboutMethod<T1, T2, T3, T4, TResult> : About<AboutMethod<T1, T2, T3, T4, TResult>>
{
    internal AboutMethod(Delegate target, string said, string file, int line) : base(target, said, file, line) { }

    /// <summary>What every caller makes true.</summary>
    public AboutMethod<T1, T2, T3, T4, TResult> Requires(Func<T1, T2, T3, T4, bool> rule, string? name = null, [CallerArgumentExpression(nameof(rule))] string said = "",
        [CallerFilePath] string file = "", [CallerLineNumber] int line = 0) { Requirements.Add(new(rule, new(name, said, file, line))); return this; }

    /// <summary>An exception that may come out, and only when this holds at the call.</summary>
    public AboutMethod<T1, T2, T3, T4, TResult> Throws<TException>(Func<T1, T2, T3, T4, bool> rule, [CallerArgumentExpression(nameof(rule))] string said = "",
        [CallerFilePath] string file = "", [CallerLineNumber] int line = 0) where TException : Exception
    { (Exceptions ??= []).Add((typeof(TException), new(rule, new("throws", said, file, line)))); return this; }

    /// <summary>What it delivers.</summary>
    public AboutMethod<T1, T2, T3, T4, TResult> Ensures(Func<T1, T2, T3, T4, TResult, bool> rule, string? name = null, [CallerArgumentExpression(nameof(rule))] string said = "",
        [CallerFilePath] string file = "", [CallerLineNumber] int line = 0) { Deliveries.Add(new(rule, new(name, said, file, line))); return this; }
}

/// <summary>Promises about one method. A rule gets the arguments, then the result.</summary>
public sealed class AboutMethod<T1, T2, T3, T4, T5, TResult> : About<AboutMethod<T1, T2, T3, T4, T5, TResult>>
{
    internal AboutMethod(Delegate target, string said, string file, int line) : base(target, said, file, line) { }

    /// <summary>What every caller makes true.</summary>
    public AboutMethod<T1, T2, T3, T4, T5, TResult> Requires(Func<T1, T2, T3, T4, T5, bool> rule, string? name = null, [CallerArgumentExpression(nameof(rule))] string said = "",
        [CallerFilePath] string file = "", [CallerLineNumber] int line = 0) { Requirements.Add(new(rule, new(name, said, file, line))); return this; }

    /// <summary>An exception that may come out, and only when this holds at the call.</summary>
    public AboutMethod<T1, T2, T3, T4, T5, TResult> Throws<TException>(Func<T1, T2, T3, T4, T5, bool> rule, [CallerArgumentExpression(nameof(rule))] string said = "",
        [CallerFilePath] string file = "", [CallerLineNumber] int line = 0) where TException : Exception
    { (Exceptions ??= []).Add((typeof(TException), new(rule, new("throws", said, file, line)))); return this; }

    /// <summary>What it delivers.</summary>
    public AboutMethod<T1, T2, T3, T4, T5, TResult> Ensures(Func<T1, T2, T3, T4, T5, TResult, bool> rule, string? name = null, [CallerArgumentExpression(nameof(rule))] string said = "",
        [CallerFilePath] string file = "", [CallerLineNumber] int line = 0) { Deliveries.Add(new(rule, new(name, said, file, line))); return this; }
}

/// <summary>Where promises about other code start: <c>using static Uphold.AboutCode;</c></summary>
public static class AboutCode
{
    /// <summary>Promises about every value of a type.</summary>
    public static AboutEvery<T> AboutEvery<T>([CallerFilePath] string file = "", [CallerLineNumber] int line = 0) => new(file, line);

    /// <summary>Promises about a method, given as a lambda that calls it.</summary>
    public static AboutMethod<TResult> About<TResult>(Func<TResult> method, [CallerArgumentExpression(nameof(method))] string said = "", [CallerFilePath] string file = "", [CallerLineNumber] int line = 0) => new(method, said, file, line);

    /// <summary>Promises about a method, given as a lambda that calls it.</summary>
    public static AboutMethod<T1, TResult> About<T1, TResult>(Func<T1, TResult> method, [CallerArgumentExpression(nameof(method))] string said = "", [CallerFilePath] string file = "", [CallerLineNumber] int line = 0) => new(method, said, file, line);

    /// <summary>Promises about a method that returns nothing.</summary>
    public static AboutMethod<T1, Nothing> About<T1>(Action<T1> method, [CallerArgumentExpression(nameof(method))] string said = "", [CallerFilePath] string file = "", [CallerLineNumber] int line = 0) => new(method, said, file, line);

    /// <summary>Promises about a method, given as a lambda that calls it.</summary>
    public static AboutMethod<T1, T2, TResult> About<T1, T2, TResult>(Func<T1, T2, TResult> method, [CallerArgumentExpression(nameof(method))] string said = "", [CallerFilePath] string file = "", [CallerLineNumber] int line = 0) => new(method, said, file, line);

    /// <summary>Promises about a method that returns nothing.</summary>
    public static AboutMethod<T1, T2, Nothing> About<T1, T2>(Action<T1, T2> method, [CallerArgumentExpression(nameof(method))] string said = "", [CallerFilePath] string file = "", [CallerLineNumber] int line = 0) => new(method, said, file, line);

    /// <summary>Promises about a method, given as a lambda that calls it.</summary>
    public static AboutMethod<T1, T2, T3, TResult> About<T1, T2, T3, TResult>(Func<T1, T2, T3, TResult> method, [CallerArgumentExpression(nameof(method))] string said = "", [CallerFilePath] string file = "", [CallerLineNumber] int line = 0) => new(method, said, file, line);

    /// <summary>Promises about a method that returns nothing.</summary>
    public static AboutMethod<T1, T2, T3, Nothing> About<T1, T2, T3>(Action<T1, T2, T3> method, [CallerArgumentExpression(nameof(method))] string said = "", [CallerFilePath] string file = "", [CallerLineNumber] int line = 0) => new(method, said, file, line);

    /// <summary>Promises about a method, given as a lambda that calls it.</summary>
    public static AboutMethod<T1, T2, T3, T4, TResult> About<T1, T2, T3, T4, TResult>(Func<T1, T2, T3, T4, TResult> method, [CallerArgumentExpression(nameof(method))] string said = "", [CallerFilePath] string file = "", [CallerLineNumber] int line = 0) => new(method, said, file, line);

    /// <summary>Promises about a method that returns nothing.</summary>
    public static AboutMethod<T1, T2, T3, T4, Nothing> About<T1, T2, T3, T4>(Action<T1, T2, T3, T4> method, [CallerArgumentExpression(nameof(method))] string said = "", [CallerFilePath] string file = "", [CallerLineNumber] int line = 0) => new(method, said, file, line);

    /// <summary>Promises about a method, given as a lambda that calls it.</summary>
    public static AboutMethod<T1, T2, T3, T4, T5, TResult> About<T1, T2, T3, T4, T5, TResult>(Func<T1, T2, T3, T4, T5, TResult> method, [CallerArgumentExpression(nameof(method))] string said = "", [CallerFilePath] string file = "", [CallerLineNumber] int line = 0) => new(method, said, file, line);

    /// <summary>Promises about a method that returns nothing.</summary>
    public static AboutMethod<T1, T2, T3, T4, T5, Nothing> About<T1, T2, T3, T4, T5>(Action<T1, T2, T3, T4, T5> method, [CallerArgumentExpression(nameof(method))] string said = "", [CallerFilePath] string file = "", [CallerLineNumber] int line = 0) => new(method, said, file, line);
}
