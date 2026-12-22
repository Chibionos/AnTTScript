using System.Collections;
using System.Globalization;
using System.Text;
using Microsoft.CodeAnalysis;
using Microsoft.CodeAnalysis.CSharp.Syntax;

namespace System.Runtime.CompilerServices { internal static class IsExternalInit; }

namespace Uphold.Analyzers
{
    /// <summary>Why the build leaves a method to the tests.</summary>
    internal sealed class Cant(string why) : Exception(why);

    /// <summary>How to make a value nobody else holds, and how C# would write it.</summary>
    internal sealed record Made(Func<object?> Make, string Text);

    /// <summary>A value of a type that's written in the code being read.</summary>
    internal sealed class Thing(INamedTypeSymbol type, Machine machine) : IComparable
    {
        public INamedTypeSymbol Type { get; } = type;
        public Dictionary<ISymbol, object?> Fields { get; private set; } = new(SymbolEqualityComparer.Default);
        public string? Message { get; set; }

        public Thing Copy() => new(Type, machine) { Fields = new(Fields, SymbolEqualityComparer.Default), Message = Message };

        public override bool Equals(object? other)
        {
            if (machine.Written(Type, "Equals", 1, typedFirst: true) is { } own && (other is Thing || other is null)) return (bool)machine.Run(own, this, [other])!;
            if (!Type.IsRecord && !Type.IsValueType) return ReferenceEquals(this, other);
            return other is Thing t && SymbolEqualityComparer.Default.Equals(t.Type, Type) && Fields.All(f => t.Fields.TryGetValue(f.Key, out var v) && Equals(f.Value, v));
        }

        public override int GetHashCode()
        {
            if (machine.Written(Type, "GetHashCode", 0) is { } own) return (int)machine.Run(own, this, [])!;
            return !Type.IsRecord && !Type.IsValueType ? System.Runtime.CompilerServices.RuntimeHelpers.GetHashCode(this) : Fields.Aggregate(17, (h, f) => unchecked(h * 31 + (f.Value?.GetHashCode() ?? 0)));
        }

        public int CompareTo(object? other) => machine.Written(Type, "CompareTo", 1) is { } own ? (int)machine.Run(own, this, [other])! : throw new Cant($"{Type.Name} has no CompareTo to run");
        public override string ToString() => machine.Written(Type, "ToString", 0) is { } own ? (string)machine.Run(own, this, [])! : Type.IsRecord ? throw new Cant("it prints a record") : Type.ToDisplayString();
    }

    internal static class Tuples
    {
        public static List<object?>? Parts(object value) =>
            value.GetType() is { IsGenericType: true, FullName: { } name } type && name.StartsWith("System.ValueTuple`", StringComparison.Ordinal) && type.GetGenericArguments().Length < 8 ? type.GetFields().Select(object? (f) => f.GetValue(value)).ToList() : null;
    }

    internal interface IOnce { int Reads { get; set; } }

    internal sealed class Once<T>(List<T> items) : IEnumerable<T>, IOnce
    {
        public int Reads { get; set; }
        public IEnumerator<T> GetEnumerator() { Reads++; return items.GetEnumerator(); }
        IEnumerator IEnumerable.GetEnumerator() => GetEnumerator();
    }

    internal static class Show
    {
        public static string Value(object? value, int deep = 4)
        {
            var text = Inner(value, deep);
            return text.Length <= 160 ? text : text.Substring(0, 160) + "...";
        }

        private static string Quote(string s)
        {
            var text = new StringBuilder("\"");
            foreach (var c in s) text.Append(c switch { '"' => "\\\"", '\\' => @"\\", '\n' => "\\n", '\r' => "\\r", '\t' => "\\t", '\0' => "\\0", _ => c.ToString() });
            return text.Append('"').ToString();
        }

        private static string Inner(object? value, int deep) => value switch
        {
            null => "null",
            string s => Quote(s),
            char c => $"'{c}'",
            bool b => b ? "true" : "false",
            double d => d.ToString("R", CultureInfo.InvariantCulture) + (d == Math.Floor(d) && Math.Abs(d) < 1e15 ? ".0" : ""),
            decimal m => m.ToString(CultureInfo.InvariantCulture) + "m",
            DateTime t => t.ToString("yyyy-MM-ddTHH:mm:ss", CultureInfo.InvariantCulture),
            _ when Tuples.Parts(value) is { } parts => $"({string.Join(", ", parts.Select(p => Inner(p, deep - 1)))})",
            IFormattable f => f.ToString(null, CultureInfo.InvariantCulture),
            _ when deep == 0 => "...",
            Thing t => t.Fields.Count == 0 ? t.Type.Name : $"{t.Type.Name} {{ {string.Join(", ", t.Fields.Where(f => f.Key is not IParameterSymbol).Take(8).Select(f => $"{f.Key.Name} = {Inner(f.Value, deep - 1)}"))} }}",
            IDictionary d => d.Count == 0 ? "{}" : $"{{ {string.Join(", ", d.Keys.Cast<object>().Take(12).Select(k => $"[{Inner(k, deep - 1)}] = {Inner(d[k], deep - 1)}"))} }}",
            IOnce => "a query",
            IEnumerable e => $"[{string.Join(", ", e.Cast<object?>().Take(20).Select(v => Inner(v, deep - 1)))}]",
            _ => value.ToString() ?? "",
        };
    }

    /// <summary>Small values for a type, the simplest first.</summary>
    internal sealed class Pool(Machine machine, List<int> numbers, List<string> words)
    {
        public static (List<int>, List<string>) Read(IEnumerable<SyntaxNode> code)
        {
            var (numbers, words) = (new List<int>(), new List<string>());
            foreach (var literal in code.SelectMany(c => c.DescendantNodes()).OfType<LiteralExpressionSyntax>())
                if (literal.Ancestors().OfType<InvocationExpressionSyntax>().FirstOrDefault() is { } call && literal.Parent?.Parent == call.ArgumentList && call.ArgumentList.Arguments.Count > 1 && call.Expression is IdentifierNameSyntax or MemberAccessExpressionSyntax { Name.Identifier.Text: "Ensures" or "Requires" }
                    && call.ArgumentList.Arguments.IndexOf((ArgumentSyntax)literal.Parent) > 0 && literal.Token.Value is string) continue; // the name of a rule
                else if (literal.Token.Value is int n) numbers.AddRange([n, n - 1, n + 1]);
                else if (literal.Token.Value is string { Length: > 0 and <= 12 } s) words.Add(s);
                else if (literal.Token.Value is char c) words.Add(c.ToString());
            return (numbers.Distinct().ToList(), words.Distinct().Take(10).ToList());
        }

        private static Made Plain(object? value) => new(() => value, Show.Value(value));
        private static List<Made> Unique(IEnumerable<Made> made) => made.GroupBy(m => m.Text).Select(g => g.First()).Take(24).ToList();

        public static IEnumerable<Made[]> Grid(List<List<Made>> pools)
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
                foreach (var _ in Reach(total, 0)) yield return (Made[])row.Clone();
        }

        public List<Made> Of(ITypeSymbol type, bool countReads = false, int deep = 0)
        {
            if (deep > 3) throw new Cant("a type nested more than 3 deep");
            if (type is INamedTypeSymbol { OriginalDefinition.SpecialType: SpecialType.System_Nullable_T } maybe) return Unique(new[] { Plain(null) }.Concat(Of(maybe.TypeArguments[0], false, deep)));
            var made = Some(type, countReads, deep);
            return type is { IsReferenceType: true, NullableAnnotation: NullableAnnotation.Annotated } ? Unique(made.Take(1).Append(Plain(null)).Concat(made.Skip(1))) : made;
        }

        private List<Made> Some(ITypeSymbol type, bool countReads, int deep)
        {
            switch (type.SpecialType)
            {
                case SpecialType.System_Boolean: return [Plain(false), Plain(true)];
                case SpecialType.System_Char: return Unique("ab 0A\né".Select(c => Plain(c)).Concat(words.SelectMany(w => w).Select(c => Plain(c))));
                case SpecialType.System_String:
                    return Unique(new[] { "", "a", "b" }.Concat(words.Take(4)).Concat([" ", "0", "ab", "A", "aa", "-1"]).Concat(words.Skip(4)).Concat(words.Take(3).SelectMany(w => new[] { w + "a", "a" + w, w + w })).Concat(["a b", "é", "\n"]).Select(s => Plain(s)));
                case SpecialType.System_Double or SpecialType.System_Single or SpecialType.System_Decimal:
                    return Unique(new[] { 0, 1, -1, 0.5, 0.1, 2.5, 100 }.Concat(numbers.Take(8).Select(n => (double)n)).Select(d => Plain(Convert.ChangeType(d, machine.Map(type), CultureInfo.InvariantCulture))));
                case >= SpecialType.System_SByte and <= SpecialType.System_UInt64:
                    return Unique(new[] { 0, 1, -1, 2, 3 }.Concat(numbers.Take(12)).Concat([5, 10, 7, 100]).Select(n => { try { return Plain(Convert.ChangeType(n, machine.Map(type), CultureInfo.InvariantCulture)); } catch (OverflowException) { return null; } }).OfType<Made>());
            }
            if (type is IArrayTypeSymbol { Rank: 1 } array) return Items(array.ElementType, "array", deep);
            if (type is not INamedTypeSymbol named || type.TypeKind is TypeKind.Delegate or TypeKind.Error or TypeKind.TypeParameter or TypeKind.Pointer) throw new Cant($"it takes a {type.ToDisplayString(SymbolDisplayFormat.MinimallyQualifiedFormat)}");
            if (type.TypeKind == TypeKind.Enum)
                return type.GetMembers().OfType<IFieldSymbol>().Where(f => f.HasConstantValue).Select(f => new Made(machine.IsWritten(type) ? () => f.ConstantValue : () => Enum.ToObject(machine.Map(type), f.ConstantValue!), $"{type.Name}.{f.Name}")).Take(24).ToList();
            if (named.IsTupleType) return Grid(named.TupleElements.Select(e => Of(e.Type, false, deep + 1)).ToList()).Take(24).Select(row => new Made(() => Activator.CreateInstance(machine.Map(type), row.Select(m => m.Make()).ToArray()), $"({string.Join(", ", row.Select(m => m.Text))})")).ToList();
            if (!machine.IsWritten(type))
            {
                switch (named.OriginalDefinition.ToDisplayString())
                {
                    case "System.Collections.Generic.IEnumerable<T>": return Items(named.TypeArguments[0], countReads ? "once" : "array", deep);
                    case "System.Collections.Generic.IReadOnlyList<T>" or "System.Collections.Generic.IReadOnlyCollection<T>": return Items(named.TypeArguments[0], "array", deep);
                    case "System.Collections.Generic.List<T>" or "System.Collections.Generic.IList<T>" or "System.Collections.Generic.ICollection<T>": return Items(named.TypeArguments[0], "list", deep);
                    case "System.Collections.Generic.HashSet<T>" or "System.Collections.Generic.ISet<T>": return Items(named.TypeArguments[0], "set", deep);
                    case "System.Collections.Generic.Dictionary<TKey, TValue>" or "System.Collections.Generic.IDictionary<TKey, TValue>" or "System.Collections.Generic.IReadOnlyDictionary<TKey, TValue>": return Maps(named, deep);
                    case "System.DateTime": return new[] { new DateTime(2024, 1, 1), new DateTime(2024, 2, 29, 23, 59, 59), new DateTime(2023, 12, 31) }.Select(d => Plain(d)).ToList();
                    case "System.TimeSpan": return new[] { TimeSpan.Zero, TimeSpan.FromDays(1), TimeSpan.FromSeconds(-1) }.Select(d => Plain(d)).ToList();
                }
                throw new Cant($"it takes a {type.ToDisplayString(SymbolDisplayFormat.MinimallyQualifiedFormat)}");
            }
            if (named.IsAbstract || named.IsStatic || named.IsUnboundGenericType || named.TypeArguments.Length > 0) throw new Cant($"it takes a {named.Name}");
            var ways = new List<Made>();
            foreach (var maker in named.InstanceConstructors.Where(c => c.DeclaredAccessibility >= Accessibility.Internal && !(named.IsRecord && c.Parameters.Length == 1 && SymbolEqualityComparer.Default.Equals(c.Parameters[0].Type, named))).OrderByDescending(c => c.Parameters.Length))
            {
                List<List<Made>> pools;
                try { pools = maker.Parameters.Select(p => Of(p.Type, false, deep + 1)).ToList(); } catch (Cant) { continue; }
                foreach (var row in Grid(pools).Take(80))
                {
                    var made = new Made(() => machine.New(named, maker, row.Select(m => m.Make()).ToArray()), $"new {named.Name}({string.Join(", ", row.Select(m => m.Text))})");
                    try { if (machine.Broken(made.Make()) is null) ways.Add(made); } catch (Thrown) { }
                    if (ways.Count >= 16) return ways;
                }
            }
            return ways.Count > 0 ? ways : throw new Cant($"it takes a {named.Name}, which the build can't make");
        }

        private static readonly System.Reflection.MethodInfo ManyOf = typeof(Pool).GetMethod(nameof(Many), System.Reflection.BindingFlags.NonPublic | System.Reflection.BindingFlags.Static)!;

        private static object Many<T>(List<object?> items, string kind)
        {
            var list = items.Select(i => (T)i!).ToList();
            return kind switch { "list" => list, "set" => new HashSet<T>(list), "once" => new Once<T>(list), _ => list.ToArray() };
        }

        public static object Collect(Type item, List<object?> items, string kind)
        {
            try { return ManyOf.MakeGenericMethod(item).Invoke(null, [items, kind])!; }
            catch (System.Reflection.TargetInvocationException e) when (e.InnerException is InvalidCastException or NullReferenceException) { throw new Cant("a list holds something of another type"); }
        }

        private static IEnumerable<List<Made>> Lists(List<Made> items)
        {
            yield return [];
            for (var n = 1; n <= 3; n++)
                foreach (var row in Grid(Enumerable.Repeat(items.Take(n == 1 ? 8 : n == 2 ? 3 : 2).ToList(), n).ToList())) yield return [.. row];
        }

        private List<Made> Items(ITypeSymbol item, string kind, int deep)
        {
            var type = machine.Map(item);
            return Lists(Of(item, false, deep + 1)).Select(list => new Made(() => Collect(type, list.Select(m => m.Make()).ToList(), kind), $"[{string.Join(", ", list.Select(m => m.Text))}]")).ToList();
        }

        private List<Made> Maps(INamedTypeSymbol type, int deep)
        {
            var (keys, items) = (Of(type.TypeArguments[0], false, deep + 1), Of(type.TypeArguments[1], false, deep + 1));
            var made = typeof(Dictionary<,>).MakeGenericType(machine.Map(type.TypeArguments[0]), machine.Map(type.TypeArguments[1]));
            return Lists(keys).Where(ks => ks.Count < 3 && ks.Select(k => k.Text).Distinct().Count() == ks.Count).SelectMany(ks => Grid(ks.Select(_ => items.Take(3).ToList()).ToList()).Select(vs => ks.Zip(vs, (k, v) => (k, v)).ToList())).Take(40)
                .Select(pairs => new Made(() =>
                {
                    var map = (IDictionary)Activator.CreateInstance(made)!;
                    foreach (var (k, v) in pairs) map[k.Make()!] = v.Make();
                    return map;
                }, pairs.Count == 0 ? "[]" : $"new() {{ {string.Join(", ", pairs.Select(p => $"[{p.k.Text}] = {p.v.Text}"))} }}")).ToList();
        }
    }
}
