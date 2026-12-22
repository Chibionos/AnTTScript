using Microsoft.CodeAnalysis;
using Uphold.Analyzers;

namespace Uphold.Tests;

/// <summary>What the build says, and that it stays quiet about what it can't judge.</summary>
public class BuildTests
{
    private const string Start = "using Uphold; using static Uphold.Promise;\n";
    private static List<Diagnostic> Say(string code) => Bench.Build(Start + code);
    private static string[] Ids(string code) => Say(code).Select(d => d.Id).ToArray();
    private static string Why(string code) { var one = Assert.Single(Say(code)); Assert.Equal("UPH100", one.Id); return one.GetMessage(); }

    [Fact] public void Code_without_promises_is_left_alone() => Assert.Empty(Say("static class C { static int F(int[] xs) => xs[0]; }"));
    [Fact] public void A_promise_goes_first() => Assert.Contains("UPH003", Ids("static class C { static int F(int n) { if (n > 1) return 1; Ensures((int r) => r > 0); return 1; } }"));
    [Fact] public void Before_works_in_a_rule() => Assert.Contains("UPH003", Ids("static class C { static int F(int n) { Total(); return Before(n); } }"));
    [Fact] public void Before_takes_a_parameter() => Assert.Contains("UPH003", Ids("static class C { static int F(List<int> xs) { Ensures((int r) => r == Before(xs.Count)); return xs.Count; } }"));
    [Fact] public void A_rule_that_reads_an_argument_too_late() => Assert.Contains("UPH004", Ids("static class C { static int F(int n) { Ensures((int r) => r >= n); n++; return n; } }"));
    [Fact] public void Something_to_do_is_a_warning() => Assert.Contains("UPH005", Ids("static class C { static int F(int n) { Todo(\"round\"); return n; } }"));
    [Fact] public void Touches_follows_helpers() => Assert.Contains("UPH002", Ids("static class D { public static DateTime Now() => DateTime.Now; } static class C { static bool F(DateTime t) { Touches(Effect.None); return D.Now() > t; } }"));
    [Fact] public void Touches_allows_what_it_says() => Assert.Empty(Say("static class C { static bool F(DateTime t) { Touches(Effect.Clock); return DateTime.Now > t; } }"));

    [Fact] public void Code_it_cant_read_is_left_to_the_tests() => Assert.Contains("async", Why("static class C { static async Task<int> F(int n) { Total(); await Task.Yield(); return n; } }"));
    [Fact] public void Files_are_left_to_the_tests() => Assert.Contains("File", Why("static class C { static string F(string s) { Total(); return File.ReadAllText(s); } }"));
    [Fact] public void A_loop_that_never_ends_doesnt_hang_the_build() => Assert.Contains("steps", Why("static class C { static int F(int n) { Total(); while (n < 9) { } return n; } }"));
    [Fact] public void A_method_that_calls_itself_for_ever_doesnt_take_the_build_down() => Assert.Single(Say("static class C { static int F(int n) { Total(); return F(n + 1); } }"), d => d.Id == "UPH100");
    [Fact] public void Something_huge_is_left_to_the_tests() => Assert.Contains("large", Why("static class C { static int F(int n) { Total(); return new string('a', 2_000_000_000).Length; } }"));
    [Fact] public void The_wrong_place_is_the_line_that_trips() => Assert.Equal(5, Say("static class C\n{ static int F(int[] xs)\n{ Total();\nreturn xs[0]; } }")[0].Location.GetLineSpan().StartLinePosition.Line + 1);
    [Fact] public void Numbers_wrap_as_in_real_code() => Assert.Contains("UPH001", Ids("static class C { static byte F(byte n) { Requires(n > 250); Ensures((byte r) => r > n); return (byte)(n + 10); } }"));
    [Fact] public void Checked_numbers_throw() => Assert.Contains("OverflowException", Say("static class C { static byte F(byte n) { Total(); return checked((byte)(n + 200)); } }")[0].GetMessage());

    /// <summary>
    /// The build reads code by itself, so it could get C# wrong. Here it and the compiled code get the same few
    /// hundred cases each, and have to give the same answers and the same exceptions.
    /// </summary>
    [Theory]
    [InlineData("int", "int a, int b", "a * 31 ^ b << 2 | a >> 1")]
    [InlineData("int", "int a, int b", "unchecked((a - int.MaxValue) * (b + 7)) % 1000")]
    [InlineData("long", "int a, uint b", "a - b")]
    [InlineData("double", "int a, double b", "a / 2 + b / 3")]
    [InlineData("decimal", "decimal a", "a / 3 - 0.1m")]
    [InlineData("string", "string a, char b", "a + b + 1 + true")]
    [InlineData("string", "string a", "a.Length > 1 ? a.Substring(1, 1) + a.Trim() : a.PadLeft(3, '.')")]
    [InlineData("string", "string a, int b", "$\"{a,4}|{b:000}|{{x}}\"")]
    [InlineData("string", "string? a", "a?.ToUpperInvariant() ?? \"none\"")]
    [InlineData("int", "int? a, int b", "(a ?? 5) + (a > b ? 1 : 0) + (a == null ? 100 : 0)")]
    [InlineData("string", "int a", "a switch { < 0 => \"below\", 0 => \"zero\", > 0 and < 3 => \"few\", _ => \"many\" }")]
    [InlineData("bool", "string a", "a is { Length: > 1 } and not \"ab\" || a is \"\"")]
    [InlineData("int", "int[] a", "a.Where(x => x > 0).Select((x, i) => x * i).Sum() + a.Length")]
    [InlineData("string", "string[] a", "string.Join(\"-\", a.OrderByDescending(x => x, StringComparer.Ordinal).ThenBy(x => x.Length))")]
    [InlineData("int[]", "int[] a", "a.GroupBy(x => x % 2).Select(g => g.Key * 10 + g.Count()).ToArray()")]
    [InlineData("int[]", "List<int> a", "a.Zip(a.Skip(1), (x, y) => y - x).Concat([9]).ToArray()")]
    [InlineData("(int, string)", "int a, string b", "(a + 1, b + b)")]
    [InlineData("int", "Dictionary<string, int> a", "a.TryGetValue(\"a\", out var v) ? v + 50 : a.Values.Sum()")]
    [InlineData("int", "char a", "a - 'a' + (char.IsDigit(a) ? 1000 : 0)")]
    [InlineData("sbyte", "sbyte a", "(sbyte)~a")]
    [InlineData("byte", "int a", "(byte)a")]
    [InlineData("int", "double a", "(int)(a * 1.5)")]
    [InlineData("bool", "DayOfWeek a", "a is DayOfWeek.Saturday or DayOfWeek.Sunday")]
    [InlineData("int", "int a, int b", "{ var n = 0; for (var i = a; i < b; i++) { if (i == 2) continue; if (i > 6) break; n += i; } return n; }")]
    [InlineData("string", "string a", "{ var made = new System.Text.StringBuilder(); foreach (var c in a) made.Insert(0, c); return made.ToString(); }")]
    [InlineData("int", "int a, int b", "{ try { return a / b; } catch (DivideByZeroException) when (a > 0) { return -1; } finally { a = 9; } }")]
    [InlineData("int", "int[] a, int b", "{ do { b++; } while (b < 3); switch (b) { case 3: b = 30; break; case > 5: return a[b]; default: b--; break; } return a.Length + b; }")]
    [InlineData("int", "int a", "{ int Fall(int n) => n < 1 ? 0 : n + Fall(n - 1); Func<int, int> twice = x => x * 2; return twice(Fall(a)); }")]
    [InlineData("int[]", "int[] a", "{ var acts = new List<Func<int>>(); foreach (var x in a) acts.Add(() => x + 1); return acts.Select(f => f()).ToArray(); }")]
    [InlineData("string", "int[] a", "{ var (x, y) = (a.Length, a.FirstOrDefault()); (x, y) = (y, x); int? z = null; z ??= x; return $\"{x} {y} {z}\"; }")]
    [InlineData("int", "string a", "{ var seen = new Dictionary<char, int>(); foreach (var c in a) seen[c] = seen.GetValueOrDefault(c) + 1; return seen.Count == 0 ? 0 : seen.Max(p => p.Value); }")]
    [InlineData("string", "int a", "{ var p = new P(a, \"x\") { Extra = 2 }; var q = p with { A = a + 1 }; return $\"{p == q}{p == new P(a, \"x\") { Extra = 2 }}{q.A + q.Extra}{q.Twice}\"; }")]
    [InlineData("int", "int a", "{ S s = new(a); var t = s; t.N++; return s.N * 10 + t.N; }")]
    [InlineData("string", "int a", "{ Shape s = a > 1 ? new Round(a) : new Box(a, 2); return s switch { Round { R: > 2 } r => \"big\" + r.R, Round => \"round\", Box b => \"box\" + b.Area(), _ => \"\" }; }")]
    [InlineData("int", "DateTime a, TimeSpan b", "(a + b).DayOfYear")]
    public void The_build_and_the_real_code_agree(string type, string parameters, string body)
    {
        const string types = """
            public sealed record P(int A, string B) { public int Extra { get; set; } public int Twice => A * 2; }
            public struct S(int n) { public int N = n; }
            public abstract class Shape { public virtual int Area() => 0; }
            public sealed class Round(int r) : Shape { public int R { get; } = r; }
            public sealed class Box(int w, int h) : Shape { private readonly int _w = w; public override int Area() => _w * h; }
            """;
        var made = Bench.Compile($"public static class C {{ public static {type} F({parameters}) {(body.StartsWith('{') ? body : $"=> {body};")} }}\n{types}");
        var method = (IMethodSymbol)made.GetTypeByMetadataName("C")!.GetMembers("F").Single();
        var machine = new Machine(made, null, null, default);
        var real = Bench.Load(made).GetType("C")!.GetMethod("F")!;
        var pool = new Pool(machine, [4, 5, 6, 200], ["ab"]);
        var tried = 0;
        foreach (var row in Pool.Grid(method.Parameters.Select(p => pool.Of(p.Type)).ToList()).Take(300))
        {
            string wanted, got;
            try { wanted = Show.Value(real.Invoke(null, System.Reflection.BindingFlags.DoNotWrapExceptions, null, row.Select(m => m.Make()).ToArray(), null)); } catch (Exception e) { wanted = e.GetType().Name; }
            try { got = Show.Value(machine.Run(method, null, row.Select(m => m.Make()).ToArray())); } catch (Thrown e) { got = e.Value.GetType().Name; }
            Assert.True(wanted == got, $"F({string.Join(", ", row.Select(m => m.Text))}) is {wanted}, and the build says {got}");
            tried++;
        }
        Assert.True(tried > 2);
    }
}
