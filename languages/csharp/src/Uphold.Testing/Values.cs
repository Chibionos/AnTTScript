using System.Collections;
using System.Globalization;
using System.Linq.Expressions;
using System.Numerics;
using System.Reflection;
using System.Text;
using System.Text.RegularExpressions;

namespace Uphold.Testing;

/// <summary>How to make a value nobody else holds, and how C# would write it.</summary>
internal sealed record Made(Func<object?> Make, string Text)
{
    public static Made Of(object? value) => new(() => value, Show.Value(value));
}

internal sealed class NoValues(string why) : Exception(why);

/// <summary>A case that a caller may not send.</summary>
internal sealed class NotThisCase : Exception;

/// <summary>What a stand-in throws when it plays a call that fails.</summary>
public sealed class FailedCall(string name) : Exception($"{name} failed");

internal interface IOnce { string Shape(); int Reads { get; set; } }

/// <summary>An IEnumerable that counts how often it's read, since a query would run again each time.</summary>
internal sealed class Once<T>(List<T> items) : IEnumerable<T>, IOnce
{
    public int Reads { get; set; }
    public string Shape() => Show.Shape(items);
    public IEnumerator<T> GetEnumerator() { Reads++; return items.GetEnumerator(); }
    IEnumerator IEnumerable.GetEnumerator() => GetEnumerator();
}

/// <summary>What the code itself suggests: the numbers and words it compares with.</summary>
internal sealed record Hints(List<long> Numbers, List<string> Words, List<double> Fractions)
{
    public static readonly Hints None = new([], [], []);

    public static Hints From(params MethodBase[] methods)
    {
        var all = methods.Select(m => Code.Constants(m)).ToList();
        return new(all.SelectMany(a => a.Numbers).Distinct().ToList(), all.SelectMany(a => a.Words).Distinct().Take(16).ToList(), all.SelectMany(a => a.Fractions).Distinct().ToList());
    }
}

/// <summary>Small values for a type, the simplest first.</summary>
internal sealed class Pool(Hints hints, Assembly near, Func<object?, bool> keeps)
{
    private const int Most = 60;
    private static readonly MethodInfo ManyOf = typeof(Pool).GetMethod(nameof(Many), BindingFlags.Static | BindingFlags.NonPublic)!;
    private static readonly MethodInfo PairsOf = typeof(Pool).GetMethod(nameof(Pairs), BindingFlags.Static | BindingFlags.NonPublic)!;

    public bool CountReads { get; init; }
    public HashSet<Type> HandedIn { get; } = [];

    public static IEnumerable<T> Mix<T>(params IEnumerable<T>[] lists)
    {
        var left = lists.Select(l => l.GetEnumerator()).ToList();
        while (left.Count > 0)
            foreach (var e in left.ToArray())
                if (e.MoveNext()) yield return e.Current; else left.Remove(e);
    }

    private static List<Made> Unique(IEnumerable<Made> made, int most = Most) => made.DistinctBy(m => m.Text).Take(most).ToList();
    private static List<Made> Plain(params object?[] values) => values.Select(Made.Of).ToList();

    private List<Made> Numbers(Type t)
    {
        long[] simple = [0, 1, -1, 2, 3, .. hints.Numbers.Take(30), 5, 10, -2, 7, 100];
        var made = new List<Made>();
        foreach (var n in simple)
            try { made.Add(Made.Of(t == typeof(BigInteger) ? new BigInteger(n) : Convert.ChangeType(n, t, CultureInfo.InvariantCulture))); } catch (OverflowException) { }
        return Unique(made);
    }

    private List<Made> Texts()
    {
        string[] plain = ["", "a", "b", " ", "ab", "aa", "A", "0", "1", "-1", "a b", "é", "\n", "ba", "10", " a", "a ", "aba"];
        var words = hints.Words;
        var joined = words.Take(8).SelectMany(w => new[] { w + "a", "a" + w, "a" + w + "b", w + w });
        var pairs = words.Take(6).SelectMany(a => words.Take(6).Where(b => a != b).Select(b => a + b));
        return Unique(plain.Take(3).Concat(Mix(plain.Skip(3), words, joined, pairs)).Select(s => Made.Of(s)));
    }

    private static IEnumerable<List<Made>> Lists(List<Made> items, int longest = 3)
    {
        yield return [];
        for (var n = 1; n <= longest; n++)
            foreach (var row in Grid(Enumerable.Repeat(items.Take(n switch { 1 => 12, 2 => 5, _ => 3 }).ToList(), n).ToList()))
                yield return [.. row];
        if (items.Count > 4)
        {
            yield return items.Take(5).ToList();
            yield return items.Take(5).Reverse().ToList();
            yield return [.. items.Take(5), .. items.Take(5)];
        }
    }

    /// <summary>All combinations, the simplest first: by how far down each list they reach.</summary>
    public static IEnumerable<Made[]> Grid(IReadOnlyList<List<Made>> pools)
    {
        if (pools.Count == 0) { yield return []; yield break; }
        if (pools.Any(p => p.Count == 0)) yield break;
        var row = new Made[pools.Count];
        IEnumerable<bool> Reach(int total, int i)
        {
            if (i == pools.Count - 1)
            {
                if (total < pools[i].Count) { row[i] = pools[i][total]; yield return true; }
                yield break;
            }
            var rest = pools.Skip(i + 1).Sum(p => p.Count - 1);
            for (var j = Math.Max(0, total - rest); j <= Math.Min(total, pools[i].Count - 1); j++)
            {
                row[i] = pools[i][j];
                foreach (var _ in Reach(total - j, i + 1)) yield return true;
            }
        }
        for (var total = 0; total <= pools.Sum(p => p.Count - 1); total++)
            foreach (var _ in Reach(total, 0))
                yield return [.. row];
    }

    public List<Made> For(ParameterInfo p, Type? instead = null)
    {
        if (Listed(p) is { } listed) return listed;
        NullabilityInfo? nulls = null;
        try { nulls = instead is null ? new NullabilityInfoContext().Create(p) : null; } catch (Exception e) when (e is NotSupportedException or InvalidOperationException or NullReferenceException or IndexOutOfRangeException) { }
        var type = instead ?? p.ParameterType;
        if (type.IsByRef) type = p.IsOut || p.IsIn ? type.GetElementType()! : throw new NoValues($"{p.Name} is passed by ref");
        return p.IsOut ? [new(() => null, $"out _")] : Of(type, nulls);
    }

    public static List<Made>? Listed(ParameterInfo p)
    {
        if (p.GetCustomAttribute<GivenAttribute>() is { } given)
            return given.Values.Select(v => Made.Of(Fit(v, p.ParameterType))).ToList();
        if (p.GetCustomAttribute<GivenFromAttribute>() is not { } from) return null;
        const BindingFlags any = BindingFlags.Static | BindingFlags.Public | BindingFlags.NonPublic;
        for (var type = p.Member.DeclaringType; type is not null; type = type.DeclaringType)
        {
            Func<object?>? read = type.GetField(from.Member, any) is { } f ? () => f.GetValue(null) : type.GetProperty(from.Member, any) is { } q ? () => q.GetValue(null) : type.GetMethod(from.Member, any, []) is { } m ? () => m.Invoke(null, null) : null;
            if (read is null) continue;
            var count = ((IEnumerable)read()!).Cast<object?>().Count();
            return Enumerable.Range(0, count).Select(i => new Made(() => Fit(((IEnumerable)read()!).Cast<object?>().ElementAt(i), p.ParameterType), Show.Value(((IEnumerable)read()!).Cast<object?>().ElementAt(i)))).ToList();
        }
        throw new NoValues($"there's no static member {from.Member} for {p.Name}");
    }

    private static object? Fit(object? v, Type to)
    {
        to = Nullable.GetUnderlyingType(to) ?? to;
        return v is null || to.IsInstanceOfType(v) ? v : to.IsEnum ? Enum.ToObject(to, v) : v is IConvertible && typeof(IConvertible).IsAssignableFrom(to) ? Convert.ChangeType(v, to, CultureInfo.InvariantCulture) : v;
    }

    public List<Made> Of(Type t, NullabilityInfo? nulls = null, int deep = 0)
    {
        if (deep > 4) throw new NoValues("a type nested more than 4 deep");
        if (Nullable.GetUnderlyingType(t) is { } inner)
            return Unique(Plain([null]).Concat(Of(inner, null, deep)));
        var made = Some(t, nulls, deep);
        return !t.IsValueType && nulls?.WriteState == NullabilityState.Nullable ? Unique(made.Take(1).Append(Made.Of(null)).Concat(made.Skip(1))) : made;
    }

    private List<Made> Some(Type t, NullabilityInfo? nulls, int deep)
    {
        if (t.IsByRefLike) throw new NoValues($"{Show.Name(t)} lives on the stack, so call it from a law that takes an array or a string");
        if (t == typeof(string)) return Texts();
        if (t == typeof(bool)) return Plain(false, true);
        if (t == typeof(char)) return Unique(Plain('a', 'b', ' ', '0', 'A', '\n', 'é', '\0').Concat(hints.Words.SelectMany(w => w).Select(c => Made.Of(c))).Concat(hints.Numbers.Where(n => n is > 32 and < 127).Select(n => Made.Of((char)n))));
        if (t == typeof(double) || t == typeof(float) || t == typeof(Half))
            return Unique(new[] { 0.0, 1, -1, 0.5, 0.1, 2.5 }.Concat(hints.Fractions.Take(8)).Concat(hints.Numbers.Take(12).Select(n => (double)n)).Concat([1e16, 1.0 / 3, -0.0, double.NaN, double.PositiveInfinity, double.NegativeInfinity])
                .Select(d => Made.Of(t == typeof(float) ? (float)d : t == typeof(Half) ? (Half)d : d)));
        if (t == typeof(decimal)) return Unique(Plain(0m, 1m, -1m, 0.1m, 0.005m, 2.675m, 1000m, 1.10m).Concat(hints.Numbers.Take(12).Select(n => Made.Of((decimal)n))));
        if (t.IsEnum) return EnumValues(t);
        if (t.IsPrimitive && t != typeof(IntPtr) && t != typeof(UIntPtr) || t == typeof(BigInteger)) return Numbers(t);
        if (t == typeof(object) || t == typeof(ValueType)) return Unique([.. Plain(0, 1, "", "a", 0.5, true, 'a'), new(() => new[] { 1 }, "new[] { 1 }"), new(() => new List<string> { "a" }, "new List<string> { \"a\" }")]);
        if (Simple(t) is { } simple) return simple;
        if (t.IsArray)
        {
            if (t.GetArrayRank() != 1) throw new NoValues($"no values for {Show.Name(t)}");
            return Items(t.GetElementType()!, nulls?.ElementType, deep, "array");
        }
        if (typeof(Delegate).IsAssignableFrom(t)) return StandIns(t, deep);
        if (t.IsGenericType)
        {
            var args = t.GetGenericArguments();
            var of = t.GetGenericTypeDefinition();
            var inside = nulls?.GenericTypeArguments;
            NullabilityInfo? At(int i) => inside is { } all && i < all.Length ? all[i] : null;
            if (of == typeof(IEnumerable<>)) return Items(args[0], At(0), deep, CountReads ? "once" : "array");
            if (of == typeof(IReadOnlyList<>) || of == typeof(IReadOnlyCollection<>)) return Items(args[0], At(0), deep, "array");
            if (of == typeof(IList<>) || of == typeof(ICollection<>) || of == typeof(List<>)) return Items(args[0], At(0), deep, "list");
            if (of == typeof(HashSet<>) || of == typeof(ISet<>) || of == typeof(IReadOnlySet<>)) return Items(args[0], At(0), deep, "set");
            if (of == typeof(IEnumerator<>)) return Items(args[0], At(0), deep, "enumerator");
            if (of == typeof(Queue<>) || of == typeof(Stack<>) || of == typeof(SortedSet<>) || of == typeof(LinkedList<>) || of == typeof(System.Collections.ObjectModel.Collection<>) || of == typeof(System.Collections.ObjectModel.ReadOnlyCollection<>))
                return Items(args[0], At(0), deep, "array").Select(m => new Made(() => Activator.CreateInstance(t, of == typeof(System.Collections.ObjectModel.Collection<>) || of == typeof(System.Collections.ObjectModel.ReadOnlyCollection<>) ? ((Array)m.Make()!).Clone() is Array a ? Listing(a, args[0]) : null : m.Make()), $"new {Show.Name(t)}({m.Text})")).ToList();
            if (of == typeof(ReadOnlyMemory<>) || of == typeof(Memory<>) || of == typeof(ArraySegment<>)) return Items(args[0], At(0), deep, "array").Select(m => new Made(() => Activator.CreateInstance(t, m.Make()), m.Text)).ToList();
            if (of == typeof(Dictionary<,>) || of == typeof(IDictionary<,>) || of == typeof(IReadOnlyDictionary<,>) || of == typeof(SortedDictionary<,>)) return Maps(t, of, args, At(0), At(1), deep);
            if (of == typeof(KeyValuePair<,>) || of.FullName!.StartsWith("System.ValueTuple`", StringComparison.Ordinal) || of.FullName.StartsWith("System.Tuple`", StringComparison.Ordinal))
                return Grid(args.Select((a, i) => Of(a, At(i), deep + 1)).ToList()).Take(Most).Select(row => new Made(() => Activator.CreateInstance(t, row.Select(m => m.Make()).ToArray()), $"({string.Join(", ", row.Select(m => m.Text))})")).ToList();
            if (of == typeof(IEqualityComparer<>) || of == typeof(IComparer<>))
                return args[0] == typeof(string) ? Plain(StringComparer.Ordinal, StringComparer.OrdinalIgnoreCase) : [Made.Of((of == typeof(IComparer<>) ? typeof(Comparer<>) : typeof(EqualityComparer<>)).MakeGenericType(args).GetProperty("Default")!.GetValue(null))];
            if (of == typeof(Lazy<>)) return Of(args[0], At(0), deep + 1).Select(m => new Made(() => Activator.CreateInstance(t, Expression.Lambda(Expression.Constant(m.Make(), args[0])).Compile()), $"new({m.Text})")).ToList();
            if (of == typeof(Task<>) || of == typeof(ValueTask<>)) return Of(args[0], At(0), deep + 1).Take(12).Select(m => new Made(() => StandIn.Finished(t, m.Make()), $"Task.FromResult({m.Text})")).ToList();
        }
        if (t == typeof(IEnumerable) || t == typeof(IList) || t == typeof(ICollection)) return Items(typeof(object), null, deep, "list");
        return Objects(t, deep);
    }

    private static List<Made> EnumValues(Type t)
    {
        var all = Enum.GetValues(t).Cast<object>().Distinct().ToList();
        if (t.IsDefined(typeof(FlagsAttribute)) && all.Count is > 1 and <= 6)
            all.AddRange(Enumerable.Range(0, 1 << all.Count).Select(bits => all.Take(6).Where((_, i) => (bits >> i & 1) == 1).Aggregate(0L, (a, v) => a | Convert.ToInt64(v))).Select(v => Enum.ToObject(t, v)).Except(all).ToList());
        return all.Take(Most).Select(Made.Of).ToList();
    }

    private static object Listing(Array a, Type item) => Activator.CreateInstance(typeof(List<>).MakeGenericType(item), a)!;

    private List<Made>? Simple(Type t)
    {
        if (t == typeof(DateTime)) return Plain(new DateTime(2024, 1, 1), new DateTime(2024, 2, 29, 23, 59, 59, 999), new DateTime(2024, 1, 1, 0, 0, 0, DateTimeKind.Utc), new DateTime(2023, 12, 31, 12, 30, 0), new DateTime(2025, 3, 31), DateTime.MinValue, DateTime.MaxValue);
        if (t == typeof(DateTimeOffset)) return Plain(new DateTimeOffset(2024, 1, 1, 0, 0, 0, TimeSpan.Zero), new DateTimeOffset(2024, 2, 29, 23, 59, 59, TimeSpan.FromHours(5.5)), new DateTimeOffset(2023, 12, 31, 23, 0, 0, TimeSpan.FromHours(-8)));
        if (t == typeof(DateOnly)) return Plain(new DateOnly(2024, 1, 1), new DateOnly(2024, 2, 29), new DateOnly(2023, 12, 31), new DateOnly(2025, 3, 31), DateOnly.MinValue, DateOnly.MaxValue);
        if (t == typeof(TimeOnly)) return Plain(TimeOnly.MinValue, TimeOnly.MaxValue, new TimeOnly(12, 30));
        if (t == typeof(TimeSpan)) return Plain(TimeSpan.Zero, TimeSpan.FromDays(1), TimeSpan.FromDays(-1), TimeSpan.FromSeconds(1), TimeSpan.FromTicks(1), new TimeSpan(400, 1, 1, 1), TimeSpan.FromMinutes(90));
        if (t == typeof(Guid)) return Plain(Guid.Empty, new Guid("00112233-4455-6677-8899-aabbccddeeff"));
        if (t == typeof(Uri)) return new[] { "https://a.b/", "https://a.b/c?d=e#f", "http://a.b:81/c%20d" }.Select(s => new Made(() => new Uri(s), $"new Uri(\"{s}\")")).ToList();
        if (t == typeof(Version)) return new[] { "1.0", "1.2.3", "0.0.1.4" }.Select(s => new Made(() => new Version(s), $"new Version(\"{s}\")")).ToList();
        if (t == typeof(StringBuilder)) return Texts().Take(20).Select(s => new Made(() => new StringBuilder((string)s.Make()!), $"new StringBuilder({s.Text})")).ToList();
        if (t == typeof(TextReader) || t == typeof(StringReader)) return Texts().Take(30).Select(s => new Made(() => new StringReader((string)s.Make()!), $"new StringReader({s.Text})")).ToList();
        if (t == typeof(TextWriter) || t == typeof(StringWriter)) return [new(() => new StringWriter(CultureInfo.InvariantCulture), "new StringWriter()")];
        if (t == typeof(Stream) || t == typeof(MemoryStream)) return new byte[][] { [], [97], [0, 255], [239, 187, 191, 97], [97, 10, 98] }.Select(b => new Made(() => new MemoryStream([.. b]), $"new MemoryStream([{string.Join(", ", b)}])")).ToList();
        if (t == typeof(CultureInfo) || t == typeof(IFormatProvider)) return new[] { "", "en-US", "de-DE", "tr-TR", "ar-SA" }.Select(c => new Made(() => CultureInfo.GetCultureInfo(c), c.Length == 0 ? "CultureInfo.InvariantCulture" : $"new CultureInfo(\"{c}\")")).ToList();
        if (t == typeof(Encoding)) return [new(() => Encoding.UTF8, "Encoding.UTF8"), new(() => Encoding.Unicode, "Encoding.Unicode")];
        if (t == typeof(StringComparer)) return [new(() => StringComparer.Ordinal, "StringComparer.Ordinal"), new(() => StringComparer.OrdinalIgnoreCase, "StringComparer.OrdinalIgnoreCase")];
        if (t == typeof(Regex)) return new[] { "", "a", "[a-z]+", "(a)|b" }.Select(s => new Made(() => new Regex(s, RegexOptions.None, TimeSpan.FromSeconds(1)), $"new Regex(\"{s}\")")).ToList();
        if (t == typeof(Type)) return Plain(typeof(int), typeof(string), typeof(List<int>));
        if (t == typeof(CancellationToken)) return [new(() => StandIn.Token, "token")];
        if (t == typeof(TimeProvider)) return [new(() => new FixedClock(), "a fixed clock")];
        if (t == typeof(Random)) return [new(() => new Random(1), "new Random(1)")];
        if (typeof(Exception) == t) return [new(() => new InvalidOperationException("a"), "new InvalidOperationException(\"a\")")];
        return null;
    }

    private sealed class FixedClock : TimeProvider
    {
        public override DateTimeOffset GetUtcNow() => new(2024, 2, 29, 12, 0, 0, TimeSpan.Zero);
        public override long GetTimestamp() => 0;
    }

    private List<Made> Items(Type item, NullabilityInfo? nulls, int deep, string kind)
    {
        var items = Of(item, nulls, deep + 1);
        var build = ManyOf.MakeGenericMethod(item).CreateDelegate<Func<List<object?>, string, object>>();
        return Lists(items).Select(list => new Made(() => build(list.Select(m => m.Make()).ToList(), kind), $"[{string.Join(", ", list.Select(m => m.Text))}]")).ToList();
    }

    private static object Many<T>(List<object?> items, string kind)
    {
        var list = items.Select(i => (T)i!).ToList();
        return kind switch { "list" => list, "set" => new HashSet<T>(list), "once" => new Once<T>(list), "enumerator" => list.GetEnumerator(), _ => list.ToArray() };
    }

    private List<Made> Maps(Type t, Type of, Type[] args, NullabilityInfo? keyNulls, NullabilityInfo? valueNulls, int deep)
    {
        var (keys, items) = (Of(args[0], keyNulls, deep + 1), Of(args[1], valueNulls, deep + 1));
        var build = PairsOf.MakeGenericMethod(args).CreateDelegate<Func<List<(object?, object?)>, object>>();
        return Lists(keys, 2).Where(ks => ks.DistinctBy(k => k.Text).Count() == ks.Count).SelectMany(ks => Grid(ks.Select(_ => items.Take(4).ToList()).ToList()).Select(vs => ks.Zip(vs).ToList())).Take(Most * 2)
            .Select(pairs => new Made(() =>
            {
                var map = build(pairs.Select(p => (p.First.Make(), p.Second.Make())).ToList());
                return of == typeof(SortedDictionary<,>) ? Activator.CreateInstance(t, map) : map;
            }, pairs.Count == 0 ? "[]" : $"new() {{ {string.Join(", ", pairs.Select(p => $"[{p.First.Text}] = {p.Second.Text}"))} }}")).ToList();
    }

    private static object Pairs<K, V>(List<(object?, object?)> pairs) where K : notnull
    {
        var map = new Dictionary<K, V>();
        foreach (var (k, v) in pairs) map[(K)k!] = (V)v!;
        return map;
    }

    private List<Made> StandIns(Type t, int deep)
    {
        if (t.ContainsGenericParameters || t.GetMethod("Invoke") is not { } invoke || invoke.GetParameters().Any(p => p.ParameterType.IsByRef || p.ParameterType.IsByRefLike)) throw new NoValues($"no stand-in for {Show.Name(t)}");
        var (answer, waits) = StandIn.Answer(invoke.ReturnType);
        var answers = answer == typeof(void) ? Plain([null]) : Of(answer, null, deep + 1).Take(4).ToList();
        return answers.Select(a => new Made(() => StandIn.Make(t, new StandIn(a, false)), $"{(waits ? "async " : "")}{Names(invoke)} => {(answer == typeof(void) ? "{ }" : a.Text)}"))
            .Append(new(() => StandIn.Make(t, new StandIn(null, true)), $"{(waits ? "async " : "")}{Names(invoke)} => throw new FailedCall()")).ToList();
    }

    private static string Names(MethodInfo invoke) => invoke.GetParameters() is { Length: 1 } ? "_" : $"({string.Join(", ", invoke.GetParameters().Select(_ => "_"))})";

    private List<Made> Objects(Type t, int deep)
    {
        if (t.ContainsGenericParameters) throw new NoValues($"{Show.Name(t)} is open");
        if (t.IsInterface || t.IsAbstract)
        {
            var real = Near(t);
            if (real.Count > 0 && deep <= 2)
            {
                var some = Unique(Mix(real.Take(4).Select(r => { try { return Of(r, null, deep + 1); } catch (NoValues) { return []; } }).ToArray()));
                if (some.Count > 0) return some;
            }
            if (t.IsInterface && t is { IsVisible: true } && !Effects.IsFramework(t.Assembly)) return [new(() => StandIn.Proxy(t), $"a stand-in for {Show.Name(t)}")];
            throw new NoValues($"{Show.Name(t)} is abstract, and nothing beside it can be made");
        }
        HandedIn.Add(t);
        var made = new List<Made>();
        string? refused = null;
        foreach (var way in Mix(Ways(t, deep).ToArray()).Take(Most * 3))
        {
            try
            {
                if (!keeps(way.Make())) continue;
            }
            catch (Exception e) when (e is not NotThisCase) { refused = e.GetType().Name; continue; }
            made.Add(way);
            if (made.Count >= Most) break;
        }
        return made.Count > 0 ? made : throw new NoValues($"couldn't make a {Show.Name(t)}{(refused is null ? "" : $", which threw {refused}")}");
    }

    private List<Type> Near(Type t)
    {
        IEnumerable<Assembly> places = t.Assembly == near ? [near] : [near, t.Assembly];
        return places.Where(a => !Effects.IsFramework(a)).SelectMany(Loadable).Where(c => c is { IsAbstract: false, IsInterface: false, ContainsGenericParameters: false } && !c.IsDefined(typeof(System.Runtime.CompilerServices.CompilerGeneratedAttribute)) && t.IsAssignableFrom(c)).OrderBy(c => c.IsVisible ? 0 : 1).ToList();
    }

    public static IEnumerable<Type> Loadable(Assembly a) { try { return a.GetTypes(); } catch (ReflectionTypeLoadException e) { return e.Types.OfType<Type>(); } }

    private IEnumerable<IEnumerable<Made>> Ways(Type t, int deep)
    {
        var name = Show.Name(t);
        var makers = t.GetConstructors().Cast<MethodBase>().ToList();
        if (makers.Count == 0) makers = t.GetConstructors(BindingFlags.Instance | BindingFlags.NonPublic).Where(c => c.IsAssembly).Cast<MethodBase>().ToList();
        makers.AddRange(t.GetMethods(BindingFlags.Static | BindingFlags.Public).Where(m => m.ReturnType == t && !m.IsSpecialName && !m.IsGenericMethod && m.GetParameters().All(p => p.ParameterType != t && !p.IsOut)));
        string? why = null;
        var any = false;
        if (t.IsValueType && makers.All(m => m.GetParameters().Length > 0)) { any = true; yield return [new(() => Activator.CreateInstance(t), $"default({name})")]; }
        foreach (var maker in makers.OrderBy(m => m.IsConstructor ? 0 : 1).ThenByDescending(m => m.GetParameters().Length).Take(8))
        {
            var ps = maker.GetParameters();
            if (ps is [{ } only] && only.ParameterType == t || ps.Any(p => p.ParameterType.IsPointer)) continue;
            if (typeof(Delegate).IsAssignableFrom(t)) continue;
            if (Effects.Hurts(maker)) { why = $"making a {name} uses files, the network or another program"; continue; }
            List<List<Made>> pools = [];
            try { foreach (var p in ps) pools.Add(new Pool(hints, near, keeps) { }.For(p, null, deep + 1)); }
            catch (NoValues e) { why = e.Message; continue; }
            any = true;
            var set = ps.Length == 0 ? Settable(t, deep) : [];
            if (set.Count > 0)
                yield return Grid(set.Select(s => s.Pool).ToList()).Select(row => new Made(() =>
                {
                    var o = Call(maker, []);
                    for (var i = 0; i < row.Length; i++) set[i].Property.SetValue(o, row[i].Make());
                    return o;
                }, $"new {name} {{ {string.Join(", ", row.Select((m, i) => $"{set[i].Property.Name} = {m.Text}"))} }}"));
            else
                yield return Grid(pools).Select(row => new Made(() => Call(maker, row.Select(m => m.Make()).ToArray()), $"{(maker.IsConstructor ? $"new {name}" : $"{name}.{maker.Name}")}({string.Join(", ", row.Select(m => m.Text))})"));
        }
        if (!any) throw new NoValues($"no way to make a {name}{(why is null ? "" : $": {why}")}");
    }

    private List<Made> For(ParameterInfo p, Type? instead, int deep)
    {
        if (Listed(p) is { } listed) return listed;
        NullabilityInfo? nulls = null;
        try { nulls = new NullabilityInfoContext().Create(p); } catch (Exception e) when (e is NotSupportedException or InvalidOperationException or NullReferenceException or IndexOutOfRangeException) { }
        return Of(instead ?? p.ParameterType, nulls, deep);
    }

    private List<(PropertyInfo Property, List<Made> Pool)> Settable(Type t, int deep)
    {
        var out_ = new List<(PropertyInfo, List<Made>)>();
        foreach (var p in t.GetProperties().Where(p => p.SetMethod is { IsPublic: true } && p.GetIndexParameters().Length == 0).Take(8))
            try
            {
                NullabilityInfo? nulls = null;
                try { nulls = new NullabilityInfoContext().Create(p); } catch (Exception e) when (e is NotSupportedException or InvalidOperationException) { }
                out_.Add((p, Of(p.PropertyType, nulls, deep + 1).Take(12).ToList()));
            }
            catch (NoValues) { }
        return out_;
    }

    private static object? Call(MethodBase m, object?[] args) => m is ConstructorInfo c ? c.Invoke(BindingFlags.DoNotWrapExceptions, null, args, null) : m.Invoke(null, BindingFlags.DoNotWrapExceptions, null, args, null);

    /// <summary>One random value, usually bigger than the small ones.</summary>
    public Made Larger(Type t, List<Made> pool, Random dice, int deep = 0)
    {
        if (deep < 4 && dice.NextDouble() < 0.8)
        {
            if (t == typeof(int)) return Made.Of(dice.Next(20) switch { 0 => int.MaxValue, 1 => int.MinValue, 2 => dice.Next(), 3 => dice.Next(-1000, 1000), _ => dice.Next(-20, 100) });
            if (t == typeof(long)) return Made.Of(dice.Next(10) switch { 0 => long.MaxValue, 1 => long.MinValue, 2 => dice.NextInt64(), _ => dice.NextInt64(-20, 1000) });
            if (t == typeof(double)) return Made.Of(dice.Next(4) switch { 0 => dice.NextDouble(), 1 => dice.Next(-99, 99), 2 => dice.NextDouble() * 2e6 - 1e6, _ => dice.NextDouble() * 20 - 10 });
            if (t == typeof(decimal)) return Made.Of(Math.Round((decimal)(dice.NextDouble() * 2000 - 1000), dice.Next(6)));
            if (t == typeof(string))
            {
                string[] parts = [.. hints.Words, "a", "b", "c", "A", " ", "1", "0", ".", "-", "_", "/", "é", "日", "\t"];
                return Made.Of(string.Concat(Enumerable.Range(0, dice.Next(1, 8)).Select(_ => parts[dice.Next(parts.Length)])));
            }
            var item = t.IsArray ? t.GetElementType() : t.IsGenericType && t.GetGenericArguments() is [{ } one] && typeof(IEnumerable).IsAssignableFrom(t) && !typeof(Delegate).IsAssignableFrom(t) ? one : null;
            if (item is not null && t.IsSZArray | t.IsInterface | (t.IsGenericType && t.GetGenericTypeDefinition() == typeof(List<>)))
            {
                List<Made> small;
                try { small = Of(item, null, deep + 1); } catch (NoValues) { return pool[dice.Next(pool.Count)]; }
                var items = Enumerable.Range(0, dice.Next(2, 9)).Select(_ => Larger(item, small, dice, deep + 1)).ToList();
                var kind = t.IsArray ? "array" : t.GetGenericTypeDefinition() is var of && (of == typeof(IEnumerable<>) && CountReads) ? "once" : of == typeof(List<>) || of == typeof(IList<>) || of == typeof(ICollection<>) ? "list" : of == typeof(ISet<>) || of == typeof(IReadOnlySet<>) ? "set" : of == typeof(IEnumerator<>) ? "enumerator" : "array";
                var build = ManyOf.MakeGenericMethod(item).CreateDelegate<Func<List<object?>, string, object>>();
                return new(() => build(items.Select(m => m.Make()).ToList(), kind), $"[{string.Join(", ", items.Select(m => m.Text))}]");
            }
        }
        return pool[dice.Next(pool.Count)];
    }
}
