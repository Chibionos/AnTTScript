using System.Collections;
using System.Diagnostics;
using System.Reflection;
using System.Text.Json.Serialization;

namespace Uphold.Testing;

/// <summary>What came out for one method, law or type.</summary>
public enum Status
{
    /// <summary>No case that was tried breaks it.</summary>
    Kept,
    /// <summary>A case breaks it.</summary>
    Broken,
    /// <summary>It couldn't be tried. This is never a pass.</summary>
    NotChecked,
}

/// <summary>How many cases to try.</summary>
public sealed record Settings
{
    /// <summary>Small cases for each method.</summary>
    public int Cases { get; init; } = 5_000;
    /// <summary>Larger ones, picked by a fixed seed.</summary>
    public int Larger { get; init; } = 500;
    /// <summary>A stop for slow code, for each method.</summary>
    public double Seconds { get; init; } = 10;
    /// <summary>How long one case may take.</summary>
    public double ForOne { get; init; } = 5;
    /// <summary>Told about each case before it runs, to name the one that takes the whole process down.</summary>
    internal Action<string>? Before { get; init; }
}

/// <summary>The outcome for one method, law or type.</summary>
public sealed class Found
{
    /// <summary>What was checked.</summary>
    public required string Name { get; init; }
    /// <summary>method, law, keeps or lawful.</summary>
    public required string Kind { get; init; }
    /// <summary>What came out.</summary>
    [JsonInclude]
    public Status Status { get; internal set; } = Status.NotChecked;
    /// <summary>The file the promise stands in.</summary>
    [JsonInclude]
    public string File { get; internal set; } = "";
    /// <summary>The line it stands on.</summary>
    [JsonInclude]
    public int Line { get; internal set; }
    /// <summary>The names of the promises.</summary>
    [JsonInclude]
    public IReadOnlyList<string> Promises { get; internal set; } = [];
    /// <summary>How many cases ran.</summary>
    [JsonInclude]
    public int Cases { get; internal set; }
    /// <summary>Whether that was every small case, and not a sample.</summary>
    [JsonInclude]
    public bool Every { get; internal set; }
    /// <summary>The cases that break a promise.</summary>
    [JsonInclude]
    public IReadOnlyList<Broken> Broken { get; internal set; } = [];
    /// <summary>Why it wasn't checked.</summary>
    [JsonInclude]
    public string Why { get; internal set; } = "";
    /// <summary>What was taken as true.</summary>
    [JsonInclude]
    public IReadOnlyList<string> Assumed { get; internal set; } = [];

    internal static Found Of(string name, string kind, string file, int line, string why, Broken? broken) => new()
    {
        Name = name, Kind = kind, File = file, Line = line, Why = why, Broken = broken is null ? [] : [broken], Status = broken is null ? Status.NotChecked : Status.Broken,
    };
}

/// <summary>Tries to break every promise on small cases, then on a sample of larger ones.</summary>
internal static class Checker
{
    private const BindingFlags All = BindingFlags.Instance | BindingFlags.Static | BindingFlags.Public | BindingFlags.NonPublic | BindingFlags.DeclaredOnly;

    public static List<Target> Targets(Assembly assembly)
    {
        var targets = new List<Target>();
        foreach (var type in Pool.Loadable(assembly))
        {
            if (type.Name.StartsWith('<')) continue;
            if (type.GetProperties(All).Any(p => p.IsDefined(typeof(KeepsAttribute)))) targets.Add(Named("keeps", Show.Name(type), type));
            if (type.IsDefined(typeof(LawfulAttribute))) targets.Add(Named("lawful", Show.Name(type), type));
            foreach (var m in type.GetMethods(All).Cast<MethodBase>().Concat(type.GetConstructors(All)))
            {
                if (m.IsDefined(typeof(PromisesAttribute))) targets.AddRange(Outside((MethodInfo)m));
                else if (m.IsDefined(typeof(LawAttribute))) targets.Add(new() { Kind = "law", Name = Named(m), Method = m, Sites = Code.Sites(m) });
                else if (m is MethodInfo && Code.Sites(m) is { Count: > 0 } sites && Owes(m))
                    targets.Add(new() { Kind = "method", Name = Named(m), Method = m, Sites = sites, File = sites.First().File, Line = sites.Min(s => s.Line) });
            }
        }
        foreach (var t in targets.Where(t => t.File.Length == 0)) (t.File, t.Line) = Sources.Of(t.Method, t.Type);
        return targets;
    }

    /// <summary>A method that only marks its loop with Shrinks, or a lambda inside another method, has no promises of its own at the top.</summary>
    private static bool Owes(MethodBase m) => !m.Name.StartsWith('<') || m.Name.Contains(">g__", StringComparison.Ordinal);

    private static Target Named(string kind, string name, Type type) => new() { Kind = kind, Name = name, Type = type };
    private static string Named(MethodBase m) => m.Name.IndexOf(">g__", StringComparison.Ordinal) is >= 0 and var at ? m.Name[(at + 4)..].Split('|')[0] : Effects.Name(m);

    private static IEnumerable<Target> Outside(MethodInfo writes)
    {
        List<About> mine;
        lock (About.Written)
        {
            About.Written.Clear();
            writes.Invoke(null, BindingFlags.DoNotWrapExceptions, null, null, null);
            mine = [.. About.Written];
            About.Written.Clear();
        }
        foreach (var about in mine)
        {
            var every = about.GetType() is { IsGenericType: true } t && t.GetGenericTypeDefinition() == typeof(AboutEvery<>) ? t.GetGenericArguments()[0] : null;
            var name = every is not null ? Show.Name(every) : $"{writes.Name}: {about.Said}";
            if (every is null) yield return new() { Kind = "method", Name = name, About = about, File = about.File, Line = about.Line };
            else
            {
                if (about.Deliveries.Count > 0) yield return new() { Kind = "keeps", Name = name, Type = every, About = about, File = about.File, Line = about.Line };
                if ((bool)about.GetType().GetProperty("IsLawful", BindingFlags.Instance | BindingFlags.NonPublic)!.GetValue(about)!) yield return new() { Kind = "lawful", Name = name, Type = every, About = about, File = about.File, Line = about.Line };
            }
        }
    }

    /// <summary>Checks each target, and hands over what it found as it goes.</summary>
    public static IEnumerable<Found> Check(IReadOnlyList<Target> targets, Settings settings, Func<Target, bool>? wanted = null)
    {
        var keepers = new Keepers(targets);
        foreach (var target in targets.Where(t => wanted?.Invoke(t) ?? true)) yield return Check(target, keepers, settings);
    }

    public static Found Check(Target target, Keepers keepers, Settings settings)
    {
        var found = new Found { Name = target.Name, Kind = target.Kind, File = target.File, Line = target.Line };
        var work = new Work(target, keepers, settings);
        var hand = new Thread(work.Go, 64 << 20) { IsBackground = true, Name = "uphold" };
        var (held, polls) = (GC.GetTotalMemory(false), 0);
        hand.Start();
        while (!hand.Join(20))
        {
            if (work.Since is not { } since) continue;
            var stuck = Stopwatch.GetElapsedTime(since).TotalSeconds > (work.Small ? settings.ForOne : settings.ForOne / 10);
            var full = ++polls % 5 == 0 && GC.GetTotalMemory(false) - held > 2L << 30 && GC.GetTotalMemory(true) - held > 2L << 30;
            if (!stuck && !full) continue;
            work.Stop = true;
            var text = work.Current;
            lock (work)
            {
                if (work.Small) work.Broken.Add(new("finishes", stuck ? $"it was still going after {settings.ForOne:g} seconds" : "it ran out of memory") { Given = text });
                else found.Why = "a larger case took too long, so it stopped there";
            }
            break;
        }
        lock (work)
        {
            found.Broken = [.. work.Broken];
            found.Cases = work.Cases;
            found.Every = work.Every && (!work.Stop || !work.Small);
            found.Promises = [.. work.Names];
            found.Assumed = [.. work.Assumed];
            if (work.Why is { } why) found.Why = why;
            found.Status = found.Broken.Count > 0 ? Status.Broken : work.Kept || (work.Stop && work.Cases > 0) ? Status.Kept : Status.NotChecked;
        }
        return found;
    }

    /// <summary>What the values of each type keep.</summary>
    internal sealed class Keepers
    {
        private readonly Dictionary<Type, List<(string Name, Func<object, bool> Test)>> _rules = [];

        public Keepers(IEnumerable<Target> targets)
        {
            foreach (var t in targets.Where(t => t.Kind == "keeps"))
            {
                var rules = _rules.TryGetValue(t.Type!, out var had) ? had : _rules[t.Type!] = [];
                foreach (var p in t.Type!.GetProperties(All).Where(p => p.IsDefined(typeof(KeepsAttribute)))) rules.Add((p.Name, v => (bool)p.GetValue(v, BindingFlags.DoNotWrapExceptions, null, null, null)!));
                foreach (var r in t.About?.Deliveries ?? []) rules.Add((r.Site.Rule, v => (bool)r.Test.Method.Invoke(r.Test.Target, BindingFlags.DoNotWrapExceptions, null, [v], null)!));
            }
        }

        public List<(string Name, Func<object, bool> Test)> For(Type t)
        {
            var all = new List<(string, Func<object, bool>)>();
            for (var at = t; at is not null; at = at.BaseType)
                if (_rules.TryGetValue(at, out var rules) || at.IsConstructedGenericType && _rules.TryGetValue(at.GetGenericTypeDefinition(), out rules)) all.AddRange(rules);
            return all;
        }

        /// <summary>The first rule that a value breaks. Looks one level into lists.</summary>
        public string? Broken(object? value)
        {
            if (_rules.Count == 0 || value is null or string) return null;
            foreach (var v in value is IOnce ? [] : value is IDictionary d ? d.Values.Cast<object?>().Take(50).Prepend(value) : value is ICollection many ? many.Cast<object?>().Take(50).Prepend(value) : [value])
                if (v is not null)
                    foreach (var (name, test) in For(v.GetType()))
                        if (!test(v)) return name;
            return null;
        }
    }

    private sealed class Work(Target target, Keepers keepers, Settings settings)
    {
        public readonly List<Broken> Broken = [];
        public readonly HashSet<string> Names = [], Assumed = [];
        public volatile bool Stop;
        public bool Small = true, Kept, Every;
        public int Cases;
        public string? Why;
        private long _since;
        private Func<string>? _text;
        private readonly long _start = Stopwatch.GetTimestamp();

        public long? Since => Interlocked.Read(ref _since) is not 0 and var s ? s : null;
        public string Current { get { try { return _text?.Invoke() ?? ""; } catch (Exception) { return ""; } } }
        private bool Late => Stop || Stopwatch.GetElapsedTime(_start).TotalSeconds > settings.Seconds;

        private void Begin(Func<string> text) { _text = text; settings.Before?.Invoke(text()); Interlocked.Exchange(ref _since, Stopwatch.GetTimestamp()); }
        private void End() => Interlocked.Exchange(ref _since, 0);

        public void Go()
        {
            string? why = null;
            var kept = false;
            try
            {
                switch (target.Kind)
                {
                    case "keeps": CheckKeeps(); break;
                    case "lawful": CheckLaws(); break;
                    default: CheckMethod(); break;
                }
                kept = Kept;
            }
            catch (Exception e) when (e is NoValues or CantTry) { why = e.Message; }
            catch (Exception e) { why = $"the checker tripped over it, {e.GetType().Name}: {e.Message}"; }
            finally { End(); }
            lock (this) { if (!Stop) { Kept = kept && why is null; Why ??= why; } }
        }

        private void Add(Broken got)
        {
            lock (this)
            {
                if (Stop) return;
                var first = Broken.FirstOrDefault(b => b.Promise == got.Promise);
                if (first is null) { Broken.Add(got); return; }
                first.Times++;
                if (first.Also.Count < 2 && got.Given != first.Given && !first.Also.Contains(got.Given)) first.Also = [.. first.Also, got.Given];
            }
        }

        private void CheckMethod()
        {
            var code = target.Code;
            if (code is MethodInfo { ContainsGenericParameters: true } || code.DeclaringType is { ContainsGenericParameters: true }) code = Closed(code);
            var on = new Target { Kind = target.Kind, Name = target.Name, Method = target.Method is null ? null : code, About = target.About, Sites = target.Sites };
            ParameterInfo?[] ps = [.. target.Method is { IsStatic: false } ? new ParameterInfo?[] { null } : [], .. code.GetParameters()];
            var rules = (target.About?.Requirements ?? []).Concat(target.About?.Deliveries ?? []).Select(r => (MethodBase)r.Test.Method);
            var pool = new Pool(Hints.From([code, .. rules]), Home(code), v => keepers.Broken(v) is null) { CountReads = target.Own };
            var pools = ps.Select(p => p is null ? pool.Of(code.DeclaringType!) : pool.For(p)).ToList();
            var reached = Effects.Reached(code, pool.HandedIn);
            if (reached.FirstOrDefault(u => (u.Effect & Effects.Unsafe) != 0) is { } bad && target.About?.Effects is null && !SaysTouches())
                throw new CantTry($"it can reach {Say(bad.Effect)} through {bad.What} in {bad.Via}, and cases don't run such code");
            var one = new Case(on, ps, keepers.Broken);
            if (target.About?.Effects is { } said) Judge(reached, said);
            foreach (var r in target.About?.Requirements ?? []) Names.Add(r.Site.Name ?? "requires");
            foreach (var r in (target.About?.Deliveries ?? []).Concat(target.About?.CallRules ?? [])) Names.Add(r.Site.Rule);
            if (target.About?.Exceptions is { } ex) Names.Add(ex.Count == 0 ? "total" : "throws");
            if (target.Kind == "law") Names.Add("law");
            var unsafeCode = reached.Any(u => (u.Effect & Effects.Unsafe) != 0);
            if (SaysTouches() && Declared() is { } declared) { Judge(reached, declared); Names.Add("touches"); }
            if (unsafeCode) { if (Broken.Count == 0) throw new CantTry("it uses files, the network or another program, and cases don't run such code"); return; }

            var (skipped, cant, over) = (0, "", (int?)null);
            Every = true;
            var small = Pool.Grid(pools).Take(settings.Cases + 1);
            var tried = 0;
            bool Next(Made[] row, bool isSmall)
            {
                if (Late || over is { } o && Cases > o + 300) { Every = false; return false; }
                Small = isSmall;
                Begin(() => one.Text(row));
                var got = one.Try(row);
                if (!isSmall && got is Broken { Promise: "finishes" }) got = new Skipped();
                if (got is true && one.HasCancel) got = CancelEverywhere(one, row);
                End();
                switch (got)
                {
                    case Skipped s: skipped++; if (cant.Length == 0) cant = s.Why; if (s.Why.Length > 0) Every = false; return true;
                    case Broken b: Add(b); over ??= Cases; break;
                }
                Cases++;
                return true;
            }
            foreach (var row in small)
            {
                if (tried++ == settings.Cases) { Every = false; break; }
                if (!Next(row, true)) break;
            }
            var dice = new Random(Seed(target.Name));
            if (ps.Any(p => p is null || Pool.Listed(p) is null && p.ParameterType != typeof(bool) && !p.ParameterType.IsEnum))
                for (var i = 0; i < settings.Larger && !Late; i++)
                    if (!Next(ps.Select((p, at) => p is null || Pool.Listed(p) is not null ? pools[at][dice.Next(pools[at].Count)] : pool.Larger(p.ParameterType, pools[at], dice)).ToArray(), false)) break;
            Names.UnionWith(one.Names);
            Assumed.UnionWith(one.Assumed);
            if (Cases == 0) { Why = cant.Length > 0 ? cant : "no case we tried is allowed by what it requires"; return; }
            if (cant.Length > 0 && Broken.Count == 0)
            {
                Why = $"some cases couldn't be tried: {cant}";
                if (Cases < skipped) return;
            }
            Kept = true;
        }

        private bool SaysTouches() => target.Own && Code.Calls(Code.Body(target.Method!)).Any(m => m.DeclaringType == typeof(Promise) && m.Name == nameof(Promise.Touches));

        private Effect? Declared()
        {
            var steps = Code.Steps(Code.Body(target.Method!));
            Effect all = 0;
            for (var i = 3; i < steps.Length; i++)
                if (steps[i].Operand is MethodBase { Name: nameof(Promise.Touches) } m && m.DeclaringType == typeof(Promise) && steps[i - 3].Operand is long bits) all |= (Effect)bits;
            return all;
        }

        private void Judge(List<Effects.Use> reached, Effect said)
        {
            foreach (var use in reached.Where(u => (u.Effect & ~said) != 0)) Add(new("touches", $"it uses {Say(use.Effect)} through {use.What}, and doesn't say so") { Given = $"{use.Via} calls {use.What}" });
        }

        private static string Say(Effect e) => e switch { Effect.Files => "files", Effect.Network => "the network", Effect.Processes => "other programs", Effect.Environment => "the environment", Effect.Clock => "the clock", _ => "chance" };

        private static int Seed(string name) => name.Aggregate(17, (a, c) => unchecked(a * 31 + c)) & int.MaxValue;

        private object CancelEverywhere(Case one, Made[] row)
        {
            for (var at = 0; at < 20; at++)
                switch (one.Try(row, at))
                {
                    case Broken b: return b;
                    case Skipped: return true;
                }
            return true;
        }

        private static Assembly Home(MethodBase code) => Code.Calls(code).Prepend(code).Select(m => m.DeclaringType!.Assembly).FirstOrDefault(a => !Effects.IsFramework(a) && a != code.DeclaringType!.Assembly) ?? code.DeclaringType!.Assembly;

        /// <summary>A generic method is tried with whole numbers, or with text when it won't take those.</summary>
        private static MethodBase Closed(MethodBase m)
        {
            foreach (var type in new[] { typeof(int), typeof(string) })
                try
                {
                    if (m.DeclaringType is { ContainsGenericParameters: true } owner)
                        m = owner.MakeGenericType(owner.GetGenericArguments().Select(_ => type).ToArray()).GetMethods(All).Cast<MethodBase>().First(o => o.MetadataToken == m.MetadataToken);
                    return m is MethodInfo { IsGenericMethodDefinition: true } open ? open.MakeGenericMethod(open.GetGenericArguments().Select(_ => type).ToArray()) : m;
                }
                catch (ArgumentException) { }
            throw new NoValues("its type parameters take neither int nor string, so write a law that calls it");
        }

        /// <summary>Every value the type agrees to make, and every short run of its public methods.</summary>
        private void CheckKeeps()
        {
            var type = target.Type!;
            if (type.ContainsGenericParameters) type = type.MakeGenericType(type.GetGenericArguments().Select(_ => typeof(int)).ToArray());
            var rules = keepers.For(target.Type!);
            if (rules.Count == 0) rules = keepers.For(type);
            foreach (var (name, _) in rules) Names.Add(name);
            var makers = type.GetConstructors(All).Where(c => !c.IsStatic).Cast<MethodBase>().ToArray();
            var careful = makers.Any(Checks);
            var pool = new Pool(Hints.From(makers), type.Assembly, v => careful || keepers.Broken(v) is null);
            var starts = pool.Of(type);
            if (Effects.Reached(makers[0], [type]).FirstOrDefault(u => (u.Effect & Effects.Unsafe) != 0) is { } bad) throw new CantTry($"it can reach {Say(bad.Effect)} through {bad.What}");
            var steps = new List<(MethodInfo Method, List<List<Made>> Pools)>();
            foreach (var m in type.GetMethods(BindingFlags.Instance | BindingFlags.Public).Where(m => m.DeclaringType is { } d && !Effects.IsFramework(d.Assembly) && !m.IsGenericMethod && !m.Name.StartsWith("get_", StringComparison.Ordinal) && m.Name is not ("Equals" or "GetHashCode" or "ToString" or "<Clone>$" or "Deconstruct" or "CompareTo" or "Dispose" or "PrintMembers")))
            {
                if (m.ReturnParameter.GetRequiredCustomModifiers().Length > 0 || typeof(Task).IsAssignableFrom(m.ReturnType)) continue; // init, or async
                if (Effects.Reached(m, [type]).Any(u => (u.Effect & Effects.Unsafe) != 0)) continue;
                try
                {
                    var some = new Pool(Hints.From(m), type.Assembly, v => keepers.Broken(v) is null);
                    steps.Add((m, m.GetParameters().Select(p => some.For(p).Take(6).ToList()).ToList()));
                }
                catch (NoValues) { }
            }
            var seen = new HashSet<string>();
            var queue = new Queue<(Made Made, int Deep)>(starts.Take(40).Select(m => (m, 0)));
            while (queue.TryDequeue(out var next))
            {
                if (Late || Cases >= settings.Cases) break;
                Begin(() => next.Made.Text);
                var value = next.Made.Make()!;
                End();
                Cases++;
                foreach (var (name, test) in rules)
                {
                    var holds = false;
                    var more = "";
                    try { holds = test(value); } catch (Exception e) { more = $", and the rule itself failed with {e.GetType().Name}: {e.Message}"; }
                    if (!holds) { Add(new(name, $"it is now {Show.Value(value)}{more}") { Given = next.Made.Text }); return; }
                }
                if (next.Deep == 3) continue;
                foreach (var (method, pools) in steps)
                    foreach (var row in Pool.Grid(pools).Take(8))
                    {
                        if (Late) break;
                        var then = Then(next.Made, method, row);
                        string key;
                        Begin(() => then.Text);
                        try { key = Show.Shape(then.Make()) + Private(then.Make()!); }
                        catch (NotThisCase) { continue; }
                        finally { End(); }
                        if (seen.Add(key)) queue.Enqueue((then, next.Deep + 1));
                    }
            }
            Kept = true;
        }

        /// <summary>A constructor that can't refuse leaves the rule to its callers.</summary>
        private static bool Checks(MethodBase maker) => Code.Steps(maker).Any(s => s.Op == System.Reflection.Emit.OpCodes.Throw || s.Operand is MethodBase { IsConstructor: false } m && !m.Name.StartsWith("get_", StringComparison.Ordinal))
            || maker.DeclaringType is { } t && !Code.Steps(maker).Any(s => s.Op == System.Reflection.Emit.OpCodes.Starg) && maker.GetParameters().Length == 0 && t.IsClass;

        private static string Private(object value) => string.Join(",", value.GetType().GetFields(BindingFlags.Instance | BindingFlags.NonPublic).Select(f => Show.Shape(f.GetValue(value), 3)));

        private static Made Then(Made made, MethodInfo method, Made[] row) => new(() =>
        {
            var value = made.Make();
            StandIn.Start();
            Watch.Listen(new Gate());
            object? back = null;
            try { back = method.Invoke(value, BindingFlags.DoNotWrapExceptions, null, row.Select(m => m.Make()).ToArray(), null); }
            catch (Exception e) when (e is not NotThisCase) { } // it said no, and has to be sound all the same
            finally { Watch.Listen(null); }
            return back is not null && back.GetType() == value!.GetType() ? back : value;
        }, method.Name.StartsWith("set_", StringComparison.Ordinal) ? $"{made.Text}, then {method.Name[4..]} = {row[^1].Text}" : $"{made.Text}.{method.Name}({string.Join(", ", row.Select(m => m.Text))})");

        /// <summary>Only listens for calls that a method doesn't allow.</summary>
        private sealed class Gate : Watch
        {
            public override void Requires(bool rule, Site site) { if (!rule) throw new NotThisCase(); }
            public override void Ensures(Func<object?, bool> rule, Delegate written, Site site) { }
            public override void Throws(Type? kind, bool when, Site site) { }
            public override void Changes(string argument, Site site) { }
            public override void Touches(Effect effects, Site site) { }
            public override void Calls(Func<IReadOnlyList<Call>, bool> rule, Site site) { }
            public override void Cancelled(Func<IReadOnlyList<Call>, bool> rule, Site site) { }
            public override void Assume(bool rule, Site site) { if (!rule) throw new NotThisCase(); }
            public override void Todo(Site site) { }
            public override object? Before(string argument) => throw new CantTry("Before works in Ensures");
        }

        private void CheckLaws()
        {
            var type = target.Type!;
            if (type.ContainsGenericParameters) type = type.MakeGenericType(type.GetGenericArguments().Select(_ => typeof(int)).ToArray());
            var makers = type.GetConstructors(All).Where(c => !c.IsStatic).Cast<MethodBase>().Append(type.GetMethod("Equals", [type]) ?? type.GetMethod("Equals", [typeof(object)])!).ToArray();
            var values = new Pool(Hints.From(makers), type.Assembly, v => keepers.Broken(v) is null).Of(type).Take(24).Select(m => (Made: m, Value: m.Make()!, Again: m.Make()!)).ToList();
            MethodInfo? Op(string name) => type.GetMethod(name, BindingFlags.Static | BindingFlags.Public | BindingFlags.FlattenHierarchy, [type, type]);
            var (same, less) = (Op("op_Equality"), Op("op_LessThan"));
            var typed = typeof(IEquatable<>).MakeGenericType(type).IsAssignableFrom(type) ? type.GetMethod("Equals", [type]) : null;
            var order = typeof(IComparable<>).MakeGenericType(type) is var c && c.IsAssignableFrom(type) ? c.GetMethod("CompareTo") : null;
            string[] shows = type.GetCustomAttribute<LawfulAttribute>()?.Shows ?? [];
            object? Read(string member, object of) => (type.GetProperty(member) ?? throw new CantTry($"{Show.Name(type)} has no property {member}")).GetValue(of);
            int Compare(object a, object b) => Math.Sign((int)order!.Invoke(a, BindingFlags.DoNotWrapExceptions, null, [b], null)!);
            bool Ask(MethodInfo m, object a, object b) => (bool)m.Invoke(m.IsStatic ? null : a, BindingFlags.DoNotWrapExceptions, null, m.IsStatic ? [a, b] : [b], null)!;
            Names.UnionWith(["equality", "hash"]);
            if (order is not null || less is not null) Names.Add("order");
            if (shows.Length > 0) Names.Add("shown");

            void Test(string name, Func<string?> law, params Made[] of)
            {
                if (Late || Broken.Any(b => b.Promise == name)) return;
                string? message;
                Begin(() => string.Join(", ", of.Select(m => m.Text)));
                try { message = law(); } catch (Exception e) when (e is not CantTry) { message = $"it threw {e.GetType().Name}: {e.Message}"; }
                End();
                Cases++;
                if (message is not null) Add(new(name, message) { Given = string.Join(", ", of.Select(m => m.Text)) });
            }
            foreach (var (made, a, again) in values)
            {
                Test("equality", () => !a.Equals(a) ? "it isn't equal to itself" : a.Equals(null) ? "it equals null" : null, made);
                Test("hash", () => a.GetHashCode() != a.GetHashCode() ? "its hash code changes" : a.Equals(again) && a.GetHashCode() != again.GetHashCode() ? "the same value made twice is equal, and has two hash codes" : null, made);
                if (order is not null) Test("order", () => Compare(a, a) != 0 ? "it doesn't come level with itself" : null, made);
            }
            foreach (var (m1, a, _) in values)
                foreach (var (m2, b, _) in values)
                {
                    Test("equality", () => a.Equals(b) != b.Equals(a) ? "one equals the other, and not the other way round" : same is not null && Ask(same, a, b) != a.Equals(b) ? "== and Equals disagree" : typed is not null && Ask(typed, a, b) != a.Equals(b) ? "the two Equals methods disagree" : null, m1, m2);
                    Test("hash", () => a.Equals(b) && a.GetHashCode() != b.GetHashCode() ? "they're equal, and have different hash codes" : null, m1, m2);
                    if (order is not null) Test("order", () => Compare(a, b) != -Compare(b, a) ? "CompareTo doesn't turn round when the two swap" : less is not null && Ask(less, a, b) != Compare(a, b) < 0 ? "< and CompareTo disagree" : null, m1, m2);
                    else if (less is not null) Test("order", () => Ask(less, a, b) && Ask(less, b, a) ? "each comes before the other" : null, m1, m2);
                    if (shows.Length > 0) Test("shown", () => a.Equals(b) && shows.FirstOrDefault(s => !Equals(Read(s, a), Read(s, b))) is { } s1 ? $"they're equal, and {s1} is {Show.Value(Read(s1, a))} and {Show.Value(Read(s1, b))}" : null, m1, m2);
                }
            foreach (var (m1, a, _) in values)
                foreach (var (m2, b, _) in values)
                    foreach (var (m3, c3, _) in values)
                    {
                        if (a.Equals(b)) Test("equality", () => b.Equals(c3) && !a.Equals(c3) ? "the first equals the second, the second the third, and the first not the third" : null, m1, m2, m3);
                        if (order is not null && Compare(a, b) <= 0) Test("order", () => Compare(b, c3) <= 0 && Compare(a, c3) > 0 ? "the first comes before the second, the second before the third, and the first after the third" : null, m1, m2, m3);
                    }
            Every = !Late;
            Kept = true;
        }
    }
}
