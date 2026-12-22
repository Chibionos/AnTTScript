using System.Collections.Concurrent;
using System.Reflection;
using System.Reflection.Emit;
using System.Runtime.CompilerServices;

namespace Uphold.Testing;

/// <summary>Reads compiled methods: what they call, and the numbers and words in them.</summary>
internal static class Code
{
    private static readonly Dictionary<short, OpCode> OpCodesByValue = typeof(OpCodes).GetFields(BindingFlags.Public | BindingFlags.Static)
        .Select(f => (OpCode)f.GetValue(null)!).ToDictionary(o => o.Value);

    internal sealed record Step(OpCode Op, object? Operand);

    private static readonly ConcurrentDictionary<MethodBase, Step[]> Known = new();

    /// <summary>The method that holds the written body: for async methods and iterators the compiler moves it to a class of its own.</summary>
    public static MethodBase Body(MethodBase method) =>
        method.GetCustomAttribute<StateMachineAttribute>() is { } moved
            ? moved.StateMachineType.GetMethod("MoveNext", BindingFlags.Instance | BindingFlags.NonPublic | BindingFlags.Public)!
            : method;

    public static Step[] Steps(MethodBase method) => Known.GetOrAdd(method, m => { try { return Read(m).ToArray(); } catch (Exception e) when (e is not OutOfMemoryException) { return []; } });

    private static IEnumerable<Step> Read(MethodBase method)
    {
        if (method.GetMethodBody()?.GetILAsByteArray() is not { } il) yield break;
        var module = method.Module;
        var typeArgs = method.DeclaringType is { IsGenericType: true } t ? t.GetGenericArguments() : null;
        var methodArgs = method is MethodInfo { IsGenericMethod: true } ? method.GetGenericArguments() : null;
        for (var at = 0; at < il.Length;)
        {
            var op = il[at] == 0xFE ? OpCodesByValue[(short)(0xFE00 | il[at + 1])] : OpCodesByValue[il[at]];
            at += op.Size;
            object? operand = null;
            var size = 4;
            switch (op.OperandType)
            {
                case OperandType.InlineNone: size = 0; break;
                case OperandType.ShortInlineBrTarget or OperandType.ShortInlineVar: size = 1; break;
                case OperandType.ShortInlineI: size = 1; operand = (long)(sbyte)il[at]; break;
                case OperandType.InlineVar: size = 2; break;
                case OperandType.InlineI: operand = (long)BitConverter.ToInt32(il, at); break;
                case OperandType.InlineI8: size = 8; operand = BitConverter.ToInt64(il, at); break;
                case OperandType.InlineR: size = 8; operand = BitConverter.ToDouble(il, at); break;
                case OperandType.ShortInlineR: operand = (double)BitConverter.ToSingle(il, at); break;
                case OperandType.InlineString: operand = module.ResolveString(BitConverter.ToInt32(il, at)); break;
                case OperandType.InlineSwitch: size = 4 + 4 * BitConverter.ToInt32(il, at); break;
                case OperandType.InlineMethod or OperandType.InlineField or OperandType.InlineType or OperandType.InlineTok:
                    try { operand = module.ResolveMember(BitConverter.ToInt32(il, at), typeArgs, methodArgs); }
                    catch (Exception e) when (e is ArgumentException or TypeLoadException or FileNotFoundException or MissingMemberException or FileLoadException) { }
                    break;
            }
            if (op.OperandType == OperandType.InlineNone && op.Name is { } name && name.StartsWith("ldc.i4.", StringComparison.Ordinal))
                operand = name[7..] == "m1" ? -1L : long.Parse(name[7..]);
            at += size;
            yield return new(op, operand);
        }
    }

    public static IEnumerable<MethodBase> Calls(MethodBase method) => Steps(method).Select(s => s.Operand).OfType<MethodBase>();

    private static bool Ours(MethodBase m) => m.DeclaringType?.Assembly == typeof(Promise).Assembly;

    /// <summary>The lines on which a method writes promises. The compiler puts them in as plain arguments.</summary>
    public static HashSet<(string File, int Line, string Word, string? Said)> Sites(MethodBase method)
    {
        var sites = new HashSet<(string, int, string, string?)>();
        var steps = Steps(Body(method));
        for (var i = 2; i < steps.Length; i++)
            if (steps[i].Operand is MethodBase m && Ours(m) && steps[i - 1].Operand is long line && steps[i - 2].Operand is string file)
                sites.Add((file, (int)line, m.Name, i > 2 && m.GetParameters().Any(p => p.Name == "said") ? steps[i - 3].Operand as string : null));
        return sites;
    }

    /// <summary>The numbers and words in a method and in the helpers it calls, without those that belong to the promises' own arguments.</summary>
    public static (List<long> Numbers, List<string> Words, List<double> Fractions) Constants(MethodBase method, int deep = 2)
    {
        var (numbers, words, fractions, seen) = (new List<long>(), new List<string>(), new List<double>(), new HashSet<MethodBase>());
        void Visit(MethodBase m, int left)
        {
            if (!seen.Add(m) || seen.Count > 200) return;
            var found = new List<object?>();
            foreach (var step in Steps(Body(m)))
            {
                if (step.Op == OpCodes.Ldnull) found.Add(null);
                else if (step.Operand is long or string or double) found.Add(step.Operand);
                if (step.Operand is not MethodBase next) continue;
                if (Ours(next))
                {
                    var extra = next.GetParameters().Count(p => p.Name is "name" or "said" or "file" or "line");
                    found.RemoveRange(Math.Max(0, found.Count - extra), Math.Min(extra, found.Count));
                }
                else if (left > 0 && next.Module == method.Module) Visit(next, left - 1);
            }
            foreach (var value in found)
                if (value is long n) numbers.AddRange([n, n - 1, n + 1]);
                else if (value is double d) fractions.Add(d);
                else if (value is string { Length: > 0 and <= 24 } s && !s.Trim('\n').Contains('\n')) words.Add(s);
                else if (value is null) continue;
        }
        Visit(method, deep);
        return (numbers.Distinct().ToList(), words.Distinct().Take(16).ToList(), fractions.Distinct().ToList());
    }
}
