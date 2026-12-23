using System.Collections;
using System.Diagnostics;
using System.Reflection;
using System.Runtime.CompilerServices;
using System.Text.Json.Serialization;
using System.Text.RegularExpressions;

namespace Uphold.Testing;

/// <summary>A case that breaks a promise.</summary>
public sealed class Broken(string promise, string message)
{
    /// <summary>The name of the rule, or its own words.</summary>
    public string Promise { get; } = promise;
    /// <summary>What happened.</summary>
    public string Message { get; } = message;
    /// <summary>The call that breaks it.</summary>
    [JsonInclude]
    public string Given { get; internal set; } = "";
    /// <summary>Up to two more calls.</summary>
    [JsonInclude]
    public IReadOnlyList<string> Also { get; internal set; } = [];
    /// <summary>How many of the cases break it.</summary>
    [JsonInclude]
    public int Times { get; internal set; } = 1;
    /// <summary>Where it went wrong, when that isn't where the promise stands.</summary>
    [JsonInclude]
    public (string File, int Line)? At { get; internal set; }
}

/// <summary>This case says nothing: a caller may not send it, or it can't be tried.</summary>
internal sealed record Skipped(string Why = "");

internal sealed class CantTry(string why) : Exception(why);

/// <summary>One thing that promises something.</summary>
internal sealed class Target
{
    public required string Kind { get; init; }
    public required string Name { get; init; }
    public MethodBase? Method { get; init; }
    public About? About { get; init; }
    public Type? Type { get; init; }
    public string File { get; set; } = "";
    public int Line { get; set; }
    public HashSet<(string File, int Line, string Word, string? Said)> Sites { get; init; } = [];
    public MethodBase Code => Method ?? About!.Target!.Method;
    public bool Own => About is null && Kind == "method";
}

/// <summary>Runs one method on one row of arguments, and says which promise broke.</summary>
internal sealed class Case(Target target, ParameterInfo?[] parameters, Func<object?, string?> broken)
{
    private const int Longest = 1000;

    private sealed class Listener(Case owner, Made[] row) : Watch
    {
        private readonly HashSet<Site> _seen = [];
        public readonly List<(Func<object?, bool> Test, Site Site)> Delivers = [];
        public readonly List<(Func<IReadOnlyList<Call>, bool> Test, Site Site)> CallRules = [], AfterCancel = [];
        public readonly HashSet<string> Changed = [];
        public List<(Type Kind, bool When)>? Exceptions;
        public Effect? Effects;
        public string? Nested;
        public object?[] Args = [];

        /// <summary>A promise of the method under test, on its first time through. A call to itself comes later.</summary>
        private bool Mine(Site site, [CallerMemberName] string word = "") => (owner._target.Sites.Contains((site.File, site.Line, word, site.Said)) || owner._target.Sites.Contains((site.File, site.Line, word, null))) && _seen.Add(site);

        private void Prologue() { foreach (var arg in Args) if (arg is IOnce once) once.Reads = 0; }

        public override void Requires(bool rule, Site site)
        {
            var mine = Mine(site);
            if (mine) { Prologue(); owner.Names.Add(site.Name ?? "requires"); }
            if (rule) return;
            if (mine || owner._target.Kind == "law") throw new NotThisCase();
            Nested = $"it made a call that breaks what that method requires: {site.Rule}";
            throw new BrokenPromise("requires", Nested, site.File, site.Line);
        }

        public override void Ensures(Func<object?, bool> rule, Delegate written, Site site) { if (Mine(site)) { Delivers.Add((rule, site)); owner.Names.Add(site.Rule); } }
        public override void Calls(Func<IReadOnlyList<Call>, bool> rule, Site site) { if (Mine(site)) { CallRules.Add((rule, site)); owner.Names.Add(site.Rule); } }
        public override void Cancelled(Func<IReadOnlyList<Call>, bool> rule, Site site) { if (Mine(site)) { AfterCancel.Add((rule, site)); owner.Names.Add(site.Rule); owner.HasCancel = true; } }
        public override void Changes(string argument, Site site) { if (Mine(site)) { Changed.Add(argument); Prologue(); } }
        public override void Todo(Site site) { if (Mine(site)) throw new CantTry($"a promise is still to do: {site.Said}"); }

        public override void Touches(Effect effects, Site site)
        {
            if (!Mine(site)) return;
            Effects = (Effects ?? 0) | effects;
            owner.Names.Add("touches");
            owner.Touching = Effects;
        }

        public override void Throws(Type? kind, bool when, Site site)
        {
            if (!Mine(site, kind is null ? "Total" : "Throws")) return;
            Prologue();
            Exceptions ??= [];
            owner.Names.Add(kind is null ? "total" : "throws");
            if (kind is not null) Exceptions.Add((kind, when));
        }

        public override void Assume(bool rule, Site site)
        {
            if (!Mine(site)) return;
            Prologue();
            owner.Assumed.Add(site.Said);
            if (!rule) throw new NotThisCase();
        }

        public override object? Before(string argument)
        {
            var at = Array.FindIndex(owner._names, n => n == argument.Trim());
            return at >= 0 ? row[at].Make() : throw new CantTry($"Before({argument}) needs a parameter or this");
        }
    }

    private readonly Target _target = target;
    private readonly string[] _names = parameters.Select(p => p?.Name ?? "this").ToArray();
    public HashSet<string> Names { get; } = [];
    public HashSet<string> Assumed { get; } = [];
    public Effect? Touching { get; set; } = target.About?.Effects;
    public bool HasCancel { get; private set; }

    public string Text(Made[] row)
    {
        if (_target.About is { } about)
        {
            var body = about.Said[(about.Said.IndexOf("=>", StringComparison.Ordinal) is >= 0 and var at ? at + 2 : 0)..].Trim();
            if (!about.Said.Contains("=>", StringComparison.Ordinal)) return $"{about.Said}({string.Join(", ", row.Select(m => m.Text))})";
            for (var i = 0; i < row.Length; i++) { var text = row[i].Text; body = Regex.Replace(body, $@"(?<![\w.""]){Regex.Escape(_names[i])}\b(?!\s*:)", _ => text); }
            return body;
        }
        var method = _target.Method!;
        var name = method.IsSpecialName && method.Name.StartsWith("get_", StringComparison.Ordinal) ? method.Name[4..] : method.Name;
        var self = parameters is [null, ..];
        var args = $"({string.Join(", ", row.Skip(self ? 1 : 0).Select(m => m.Text))})";
        if (method.IsSpecialName && method.Name.StartsWith("get_", StringComparison.Ordinal)) args = "";
        return (self ? row[0].Text + "." : method.DeclaringType is { } owner && !name.StartsWith('<') ? Show.Name(owner) + "." : "") + (name.StartsWith('<') ? _target.Name : name) + args;
    }

    private object? Invoke(object?[] args)
    {
        if (_target.About is { Target: { } lambda }) return lambda.Method.Invoke(lambda.Target, BindingFlags.DoNotWrapExceptions, null, args, null);
        return parameters is [null, ..] ? _target.Method!.Invoke(args[0], BindingFlags.DoNotWrapExceptions, null, args[1..], null) : _target.Method!.Invoke(null, BindingFlags.DoNotWrapExceptions, null, args, null);
    }

    private static bool Ask(Rule rule, object?[] have)
    {
        try { return (bool)rule.Test.Method.Invoke(rule.Test.Target, BindingFlags.DoNotWrapExceptions, null, have, null)!; }
        catch (Exception e) when (e is not (NotThisCase or CantTry)) { throw new RuleFailed(rule.Site.Rule, e); }
    }

    private sealed class RuleFailed(string rule, Exception why) : Exception($"\"{rule}\" itself failed with {why.GetType().Name}: {why.Message}");

    public object Try(Made[] row, int? cancelAt = null)
    {
        object got;
        try { got = Run(row, cancelAt) ?? (object)true; }
        catch (Exception e) when (e is OutOfMemoryException or InsufficientExecutionStackException) { got = new Broken("finishes", "it ran out of memory"); }
        if (got is Broken { Given: "" } b) b.Given = Text(row);
        return got;
    }

    private object? Run(Made[] row, int? cancelAt)
    {
        var stage = StandIn.Start();
        var args = row.Select(m => m.Make()).ToArray();
        for (var i = 0; i < args.Length; i++) if (args[i] is Delegate d && StandIn.Behind(d) is { } who) who.Name = _names[i];
        var hear = new Listener(this, row) { Args = args };
        var about = _target.About;
        var after = -1;
        try
        {
            foreach (var rule in about?.Requirements ?? []) if (!Ask(rule, args)) return new Skipped();
            object? result;
            Watch.Listen(hear);
            using var asserts = new Asserts();
            try
            {
                result = Invoke(args);
                result = Settle(result, stage, cancelAt, ref after);
                if (cancelAt is not null) return after < 0 ? new Skipped("no such wait") : Cancelled(hear, stage, after);
            }
            catch (OperationCanceledException) when (after >= 0) { return Cancelled(hear, stage, after); }
            catch (Exception e) when (e is not (NotThisCase or CantTry or OutOfMemoryException)) { return Threw(e is AggregateException { InnerExceptions: [var one] } ? one : e, hear, row); }
            if (hear.Nested is { } nested) return new Broken("requires", nested);
            foreach (var arg in args) if (_target.Own && arg is IOnce { Reads: > 1 } once) return new Broken("reads it once", $"it read {_names[Array.IndexOf(args, arg)]} {once.Reads} times, and a query would run again each time");
            return Judge(hear, stage, args, row, result);
        }
        catch (NotThisCase) { return new Skipped(); }
        finally { Watch.Listen(null); }
    }

    private object? Judge(Listener hear, StandIn.Stage stage, object?[] args, Made[] row, object? result)
    {
        if (_target.Kind == "law") return result is true ? null : new Broken("law", "it is false for this case");
        var empty = result is Nothing;
        string Came() => empty ? $"it left {Left(args)}" : $"it returned {Show.Value(result)}" + (hear.Changed.Count > 0 ? $", and left {Left(args, hear.Changed)}" : "");
        foreach (var (test, site) in hear.Delivers)
        {
            try { if (test(result)) continue; }
            catch (Exception e) when (e is not (NotThisCase or CantTry)) { return new Broken(site.Rule, $"it returned {Show.Value(result)}, and the rule itself failed with {Show.Error(e)}"); }
            return new Broken(site.Rule, Came());
        }
        foreach (var rule in _target.About?.Deliveries ?? [])
            try { if (!Ask(rule, [.. args, result])) return new Broken(rule.Site.Rule, Came()); }
            catch (RuleFailed e) { return new Broken(rule.Site.Rule, $"it returned {Show.Value(result)}, and {e.Message}"); }
        foreach (var (test, site) in hear.CallRules.Concat(_target.About?.CallRules.Select(r => ((Func<IReadOnlyList<Call>, bool>)r.Test, r.Site)) ?? []))
            if (!test(stage.Log)) return new Broken(site.Rule, $"it made these calls: {Log(stage.Log)}");
        if (broken(result) is { } rule1) return new Broken(rule1, $"the result breaks what every {Show.Name(result!.GetType())} keeps: {Show.Value(result)}");
        for (var i = 0; i < args.Length; i++) if (broken(args[i]) is { } rule2) return new Broken(rule2, $"{_names[i]} breaks what every {Show.Name(args[i]!.GetType())} keeps: {Show.Value(args[i])}");
        if (result is null && _target.Method is MethodInfo { ReturnType: { IsGenericParameter: false, IsValueType: false } } m && Says(m) == NullabilityState.NotNull) return new Broken("never null", "it returned null, and its type says it never does");
        if (empty) return null;
        for (var i = 0; i < args.Length; i++)
        {
            if (args[i] is null or string or ValueType or Delegate or TextReader or TextWriter or Stream or IEnumerator or Random || _names[i] == "this" || hear.Changed.Contains(_names[i]) || _target.About?.Changed.Contains(_names[i]) == true) continue;
            if (Show.Shape(args[i]) != Show.Shape(row[i].Make())) return new Broken("changes", $"it changed {_names[i]}, which its caller still holds, to {Show.Value(args[i])}");
        }
        return null;
    }

    private static NullabilityState Says(MethodInfo m)
    {
        try { return new NullabilityInfoContext().Create(m.ReturnParameter).ReadState; } catch (Exception e) when (e is NotSupportedException or InvalidOperationException or NullReferenceException or IndexOutOfRangeException) { return NullabilityState.Unknown; }
    }

    private string Left(object?[] args, HashSet<string>? only = null) => string.Join(", ", args.Select((a, i) => (Name: _names[i], Value: a)).Where(a => only?.Contains(a.Name) ?? true).Select(a => $"{a.Name} as {Show.Value(a.Value)}"));
    private static string Log(IReadOnlyList<Call> log) => log.Count == 0 ? "none" : string.Join(", ", log.Select(c => $"{c.Name}({string.Join(", ", c.Args.Select(a => a is CancellationToken ? "token" : Show.Value(a)))})"));

    private static object? Cancelled(Listener hear, StandIn.Stage stage, int after)
    {
        var later = stage.Log.Skip(after).ToList();
        foreach (var (test, site) in hear.AfterCancel)
            if (!test(later)) return new Broken(site.Rule, $"after its token was cancelled, it still made these calls: {Log(later)}");
        return null;
    }

    private object? Threw(Exception error, Listener hear, Made[] row)
    {
        Broken Broke(string promise, string more = "") => new(promise, $"it threw {Show.Error(error)}{more}") { At = Place(error) };
        if (Show.Behind(error).FirstOrDefault(e => e is FileNotFoundException { FileName: { } f } && f.Contains("Version=", StringComparison.Ordinal) || e is FileLoadException) is { } missing)
            throw new CantTry($"it needs another assembly that isn't here: {missing.Message.ReplaceLineEndings(" ").Trim()}");
        if (error is BrokenPromise bad) return new Broken(bad.Promise, bad.Message) { At = (bad.File, bad.Line) };
        if (error is Asserts.False said) return new Broken(said.Message, "a Debug.Assert is false") { At = Place(error) };
        var listed = hear.Exceptions ?? _target.About?.Exceptions?.Select(e => (e.Kind, e.When is null || Ask(e.When, row.Select(m => m.Make()).ToArray()))).ToList();
        if (error is FailedCall) return listed is { Count: 0 } ? new Broken("total", "it let a failed call through") : null;
        if (error is RuleFailed) return new Skipped(error.Message);
        if (_target.Kind == "law") return Broke("law");
        if (listed is null) return Slip(error) ? Broke("doesn't crash") : null;
        var allowed = listed.Where(e => e.Kind.IsInstanceOfType(error)).ToList();
        if (allowed.Count == 0) return Broke(listed.Count == 0 ? "total" : "throws", listed.Count == 0 ? "" : ", which it doesn't list");
        return allowed.Any(e => e.Item2) ? null : Broke("throws", ", and nothing it lists allows that here");
    }

    /// <summary>Whether code tripped, or chose to throw. The runtime throws some kinds by itself, and the framework throws others when it's called wrongly.</summary>
    private static bool Slip(Exception error)
    {
        if (error is NullReferenceException or IndexOutOfRangeException or InvalidCastException or DivideByZeroException or OverflowException or ArrayTypeMismatchException) return true;
        var frames = new StackTrace(error).GetFrames().Select(f => f.GetMethod()).OfType<MethodBase>().ToList();
        if (frames is [var first, ..] && first.DeclaringType is { } type && !Effects.IsFramework(type.Assembly)) return false;
        return !frames.TakeWhile(m => m.DeclaringType is { } t && Effects.IsFramework(t.Assembly)).Any(m => m.Name.StartsWith("ThrowIf", StringComparison.Ordinal))
            && error is ArgumentException or InvalidOperationException or KeyNotFoundException or FormatException;
    }

    private static (string, int)? Place(Exception e)
    {
        foreach (var f in new StackTrace(e, true).GetFrames())
            if (f.GetFileName() is { } file && f.GetFileLineNumber() > 0 && f.GetMethod()?.DeclaringType?.Assembly != typeof(Case).Assembly) return (file, f.GetFileLineNumber());
        return null;
    }

    // ---- results that come later, or one at a time

    private object? Settle(object? result, StandIn.Stage stage, int? cancelAt, ref int after)
    {
        var declared = _target.Method is MethodInfo m ? m.ReturnType : _target.About?.Target?.Method.ReturnType ?? typeof(object);
        if (declared == typeof(void)) return default(Nothing);
        if (result is null) return null;
        if (declared.IsGenericType && declared.GetGenericTypeDefinition() == typeof(IAsyncEnumerable<>)) { result = Helper(nameof(Gather), declared, result); declared = result!.GetType(); }
        if (result is ValueTask plain) result = plain.AsTask();
        else if (declared.IsGenericType && declared.GetGenericTypeDefinition() == typeof(ValueTask<>)) result = declared.GetMethod("AsTask")!.Invoke(result, null);
        if (result is Task task)
        {
            Drive(task, stage, cancelAt, ref after);
            var type = task.GetType();
            while (type is not null && !(type.IsGenericType && type.GetGenericTypeDefinition() == typeof(Task<>))) type = type.BaseType;
            if (type is null || type.GetGenericArguments()[0].Name == "VoidTaskResult") { task.GetAwaiter().GetResult(); return default(Nothing); }
            task.GetAwaiter().GetResult();
            result = type.GetProperty("Result")!.GetValue(task);
            declared = type.GetGenericArguments()[0];
        }
        if (result is null || result is string) return result;
        if (declared == typeof(IEnumerable)) return ((IEnumerable)result).Cast<object?>().Take(Longest).ToList();
        if (declared.IsGenericType && declared.GetGenericTypeDefinition() == typeof(IEnumerable<>)) return Helper(nameof(Read), declared, result);
        if (declared.IsGenericType && declared.GetGenericTypeDefinition() == typeof(IEnumerator<>)) return Helper(nameof(ReadOn), declared, result);
        return result;
    }

    private static object? Helper(string name, Type declared, object value) =>
        typeof(Case).GetMethod(name, BindingFlags.Static | BindingFlags.NonPublic)!.MakeGenericMethod(declared.GetGenericArguments()[0]).Invoke(null, BindingFlags.DoNotWrapExceptions, null, [value], null);

    private static List<T> Read<T>(IEnumerable<T> many) => many.Take(Longest).ToList();
    private static List<T> ReadOn<T>(IEnumerator<T> many) { var list = new List<T>(); while (list.Count < Longest && many.MoveNext()) list.Add(many.Current); return list; }
    private static async Task<IEnumerable<T>> Gather<T>(IAsyncEnumerable<T> many) { var list = new List<T>(); await foreach (var item in many) { list.Add(item); if (list.Count >= Longest) break; } return list; }

    private static void Drive(Task task, StandIn.Stage stage, int? cancelAt, ref int after)
    {
        for (var waits = 0; !task.IsCompleted;)
        {
            if (!stage.Waiting.TryDequeue(out var next))
            {
                if (((IAsyncResult)task).AsyncWaitHandle.WaitOne(3000)) break;
                throw new CantTry("it waits for something that doesn't come here, like a real timer");
            }
            if (waits++ == cancelAt) { after = stage.Log.Count; stage.Source.Cancel(); }
            if (next.Given is { IsCancellationRequested: true } token) { next.Task.SetCanceled(token); continue; }
            object? answer;
            try { answer = next.Answer(); } catch (FailedCall e) { next.Task.SetException(e); continue; }
            next.Task.SetResult(answer);
        }
    }

    /// <summary>Turns a false Debug.Assert into an exception while a case runs.</summary>
    private sealed class Asserts : IDisposable
    {
        internal sealed class False(string message) : Exception(message);
        private static readonly AsyncLocal<bool> Here = new();
        private static readonly object Once = new();
        private static bool s_placed;

        private sealed class Listener : TraceListener
        {
            public override void Write(string? message) { }
            public override void WriteLine(string? message) { }
            public override void Fail(string? message) => Fail(message, null);
            public override void Fail(string? message, string? detail) { if (Here.Value) throw new False(string.IsNullOrEmpty(message) ? "claim" : message); }
        }

        public Asserts()
        {
            lock (Once)
                if (!s_placed)
                {
                    s_placed = true;
                    Trace.Listeners.Insert(0, new Listener());
                }
            Here.Value = true;
        }

        public void Dispose() => Here.Value = false;
    }
}
