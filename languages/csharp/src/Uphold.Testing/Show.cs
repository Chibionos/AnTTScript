using System.Collections;
using System.Globalization;
using System.Numerics;
using System.Reflection;
using System.Runtime.CompilerServices;
using System.Text;

namespace Uphold.Testing;

/// <summary>Values as C# would write them, and what of them others can see.</summary>
internal static class Show
{
    private static readonly Dictionary<Type, string> Words = new()
    {
        [typeof(int)] = "int", [typeof(string)] = "string", [typeof(bool)] = "bool", [typeof(long)] = "long", [typeof(double)] = "double", [typeof(decimal)] = "decimal",
        [typeof(char)] = "char", [typeof(byte)] = "byte", [typeof(object)] = "object", [typeof(float)] = "float", [typeof(short)] = "short", [typeof(uint)] = "uint",
        [typeof(ulong)] = "ulong", [typeof(ushort)] = "ushort", [typeof(sbyte)] = "sbyte", [typeof(void)] = "void",
    };

    public static string Name(Type t)
    {
        if (Words.TryGetValue(t, out var word)) return word;
        if (t.IsArray) return $"{Name(t.GetElementType()!)}[{new string(',', t.GetArrayRank() - 1)}]";
        if (Nullable.GetUnderlyingType(t) is { } inner) return Name(inner) + "?";
        var name = t.Name.Split('`')[0];
        if (t.IsGenericType) name += $"<{string.Join(", ", t.GetGenericArguments().Skip(t.DeclaringType?.GetGenericArguments().Length ?? 0).Select(Name))}>";
        return t is { IsNested: true, IsGenericParameter: false } && !t.DeclaringType!.IsDefined(typeof(CompilerGeneratedAttribute)) ? $"{Name(t.DeclaringType!)}.{name}".Replace("<>.", ".") : name.Replace("<>", "");
    }

    /// <summary>An exception with its message, and what is behind it when it only wraps another.</summary>
    public static string Error(Exception e) => $"{e.GetType().Name}: {e.Message.ReplaceLineEndings(" ")}{(e is TargetInvocationException or TypeInitializationException or AggregateException && e.InnerException is { } inner ? $" It was {Error(inner)}" : "")}";

    /// <summary>An exception and those behind it.</summary>
    public static IEnumerable<Exception> Behind(Exception? e) { for (; e is not null; e = e.InnerException) yield return e; }

    public static string Quote(string s)
    {
        var text = new StringBuilder("\"");
        foreach (var c in s)
            text.Append(c switch { '"' => "\\\"", '\\' => @"\\", '\n' => "\\n", '\r' => "\\r", '\t' => "\\t", '\0' => "\\0", _ when char.IsControl(c) || char.IsSurrogate(c) && !s.IsNormalizedSafe() => $"\\u{(int)c:x4}", _ => c.ToString() });
        return text.Append('"').ToString();
    }

    private static bool IsNormalizedSafe(this string s) { try { s.IsNormalized(); return true; } catch (ArgumentException) { return false; } }

    public static string Value(object? value, int deep = 5)
    {
        var text = Inner(value, deep);
        return text.Length <= 240 ? text : text[..240] + "...";
    }

    private static string Inner(object? value, int deep)
    {
        var invariant = CultureInfo.InvariantCulture;
        switch (value)
        {
            case null: return "null";
            case Nothing: return "nothing";
            case string s: return Quote(s);
            case char c: return $"'{(c == '\'' ? "\\'" : Quote(c.ToString())[1..^1].Replace("\\\"", "\""))}'";
            case bool b: return b ? "true" : "false";
            case double d: return d.ToString("R", invariant) + (d == Math.Floor(d) && Math.Abs(d) < 1e15 ? ".0" : "");
            case float f: return f.ToString("R", invariant) + "f";
            case decimal m: return m.ToString(invariant) + "m";
            case Enum e: return Enum.IsDefined(e.GetType(), e) ? $"{e.GetType().Name}.{e}" : $"({e.GetType().Name}){e:D}";
            case long or uint or ulong or int or short or byte or sbyte or ushort or BigInteger: return ((IFormattable)value).ToString(null, invariant);
            case DateTime t: return $"{t.ToString("yyyy-MM-ddTHH:mm:ss.FFFFFFF", invariant)}{(t.Kind == DateTimeKind.Utc ? "Z" : "")}";
            case IFormattable f when Effects.IsFramework(value.GetType().Assembly): return f.ToString(null, invariant);
            case Type { IsGenericTypeDefinition: true } t: return $"typeof({Name(t).Split('<')[0]}<{new string(',', t.GetGenericArguments().Length - 1)}>)";
            case Type t: return $"typeof({Name(t)})";
            case Exception e: return Error(e);
            case StringBuilder b: return $"StringBuilder {Quote(b.ToString())}";
            case Delegate d when StandIn.Behind(d) is { } who: return who.ToString();
            case Delegate: return "a function";
        }
        if (deep == 0) return Name(value.GetType());
        if (value is IDictionary map && Safe(() => map.Keys.Cast<object>().Take(20).Select(k => $"[{Inner(k, deep - 1)}] = {Inner(map[k], deep - 1)}").ToList()) is { } pairs)
            return pairs.Count == 0 ? "{}" : $"{{ {string.Join(", ", pairs)} }}";
        if (value is ITuple tuple) return $"({string.Join(", ", Enumerable.Range(0, tuple.Length).Select(i => Inner(tuple[i], deep - 1)))})";
        if (value is IEnumerable many && (value is ICollection || Effects.IsFramework(value.GetType().Assembly) || value is IOnce || Generic(value, typeof(IReadOnlyCollection<>))) && Safe(() => many.Cast<object?>().Take(20).Select(v => Inner(v, deep - 1)).ToList()) is { } items)
            return $"[{string.Join(", ", items)}]";
        if (Effects.IsFramework(value.GetType().Assembly)) return Safe(value.ToString) ?? Name(value.GetType());
        var seen = Members(value.GetType()).Select(m => (m.Name, Value: Safe(() => Inner(m.Get(value), deep - 1)))).Where(m => m.Value is not null).Take(12).Select(m => $"{m.Name} = {m.Value}").ToList();
        if (seen.Count == 0) seen = value.GetType().GetFields(BindingFlags.Instance | BindingFlags.NonPublic).Take(8).Select(f => $"{Field(f.Name)} = {Safe(() => Inner(f.GetValue(value), deep - 1)) ?? "?"}").ToList();
        return seen.Count == 0 ? $"{Name(value.GetType())}" : $"{Name(value.GetType())} {{ {string.Join(", ", seen)} }}";
    }

    private static string Field(string name) => name.StartsWith('<') ? name[1..name.IndexOf('>')] : name;

    public static bool Generic(object value, Type of) => value.GetType().GetInterfaces().Any(i => i.IsGenericType && i.GetGenericTypeDefinition() == of);

    private static T? Safe<T>(Func<T> f) where T : class? { try { return f(); } catch (Exception e) when (e is not (OutOfMemoryException or NotThisCase)) { return null; } }

    internal sealed record Member(string Name, Func<object, object?> Get);

    private static readonly System.Collections.Concurrent.ConcurrentDictionary<Type, Member[]> Known = new();

    /// <summary>Public fields and public properties that only hand out a field. Others run code, or are nobody's business.</summary>
    public static Member[] Members(Type type) => Known.GetOrAdd(type, static t =>
    [
        .. t.GetFields(BindingFlags.Instance | BindingFlags.Public).Select(f => new Member(f.Name, f.GetValue)),
        .. t.GetProperties(BindingFlags.Instance | BindingFlags.Public).Where(p => p.GetIndexParameters().Length == 0 && p.GetMethod is { IsPublic: true } get && Plain(get)).Select(p => new Member(p.Name, p.GetValue)),
    ]);

    private static bool Plain(MethodInfo get) => get.IsDefined(typeof(CompilerGeneratedAttribute)) || Code.Steps(get) is { Length: <= 6 } steps && steps.Any(s => s.Operand is FieldInfo) && !steps.Any(s => s.Operand is MethodBase);

    /// <summary>What a value holds, in a form that can be compared even when its type has no Equals.</summary>
    public static string Shape(object? value, int deep = 6)
    {
        switch (value)
        {
            case null or string or char or bool or IFormattable or Type or Delegate or Exception: return Inner(value, 1);
            case StringBuilder b: return b.ToString();
            case MemoryStream m: return $"{m.Position}:{Convert.ToHexString(m.ToArray())}";
        }
        if (deep == 0) return Name(value.GetType());
        if (value is IOnce once) return once.Shape();
        if (value is IDictionary map) return $"{{{string.Join(",", map.Keys.Cast<object>().Select(k => Shape(k, deep - 1) + "=" + Shape(map[k], deep - 1)))}}}";
        if (value is ITuple tuple) return $"({string.Join(", ", Enumerable.Range(0, tuple.Length).Select(i => Shape(tuple[i], deep - 1)))})";
        if (value is IEnumerable many && (value is ICollection || Generic(value, typeof(IReadOnlyCollection<>)) || Generic(value, typeof(ICollection<>)))) return $"[{string.Join(",", many.Cast<object?>().Select(v => Shape(v, deep - 1)))}]";
        return Effects.IsFramework(value.GetType().Assembly) ? Name(value.GetType()) : $"{Name(value.GetType())}{{{string.Join(",", Members(value.GetType()).Select(m => m.Name + "=" + (Safe(() => Shape(m.Get(value), deep - 1)) ?? "?")))}}}";
    }
}
