using System.Text.Json;
using Uphold.Testing;

namespace Uphold.Tests;

/// <summary>What the checker finds, what it leaves alone, and what it never calls a pass.</summary>
public class CheckerTests
{
    private static Found One(string code) => Assert.Single(Bench.Check("using Uphold; using static Uphold.Promise; using static Uphold.AboutCode;\n" + code));
    private static string[] Rules(string code) => One(code).Broken.Select(b => b.Promise).ToArray();
    private static void Kept(string code) { var f = One(code); Assert.True(f.Status == Status.Kept, Report.Text([f])); }
    private static string Left(string code) { var f = One(code); Assert.Equal(Status.NotChecked, f.Status); Assert.Equal(2, Report.ExitCode([f])); return f.Why; }

    [Fact] public void It_names_the_case() => Assert.Equal("C.Half(1)", One("static class C { static int Half(int n) { Ensures((int r) => r * 2 == n); return n / 2; } }").Broken[0].Given);
    [Fact] public void A_rule_without_a_name_uses_its_own_words() => Assert.Equal(["(int r) => r * 2 == n"], Rules("static class C { static int Half(int n) { Ensures((int r) => r * 2 == n); return n / 2; } }"));
    [Fact] public void Numbers_in_the_code_are_tried() => Assert.Equal(["small"], Rules("static class C { static int F(int n) { Ensures((int r) => r < 9000, \"small\"); return n == 7341 ? 9001 : 0; } }"));
    [Fact] public void Words_in_a_helper_are_tried() => Assert.Equal(["short"], Rules("static class C { static bool Odd(string s) => s == \"zebra\"; static string F(string s) { Ensures((string r) => r != \"no\", \"short\"); return Odd(s) ? \"no\" : \"\"; } }"));
    [Fact] public void An_exception_that_the_code_chose_is_fine() => Kept("static class C { static int F(int n) { Ensures((int r) => r > 0); if (n < 1) throw new ArgumentException(\"small\"); return n; } }");
    [Fact] public void A_guard_from_the_framework_is_a_choice_too() => Kept("static class C { static int F(int n) { Ensures((int r) => r > 0); ArgumentOutOfRangeException.ThrowIfLessThan(n, 1); return n; } }");
    [Fact] public void An_exception_that_the_framework_threw_is_a_slip() => Assert.Equal(["doesn't crash"], Rules("static class C { static int F(List<int> xs) { Ensures((int r) => true); return xs.First(); } }"));
    [Fact] public void Throws_lists_every_kind() => Assert.Equal(["throws"], Rules("static class C { static int F(string s) { Throws<FormatException>(); return int.Parse(s + \"000000000\"); } }"));
    [Fact] public void Null_where_the_type_says_never() => Assert.Equal(["never null"], Rules("static class C { static string F(int n) { Total(); return n == 3 ? null! : \"\"; } }"));
    [Fact] public void A_null_is_only_tried_where_the_type_allows_it() => Kept("static class C { static int F(string s) { Total(); return s.Length; } }");
    [Fact] public void A_null_is_tried_where_the_type_allows_it() => Assert.Equal(["total"], Rules("static class C { static int F(string? s) { Total(); return s!.Length; } }"));
    [Fact] public void A_call_against_what_the_other_method_requires() => Assert.Contains("requires", Bench.Check("using static Uphold.Promise; static class C { static int G(int n) { Requires(n > 0); return n; } static int F(int n) { Total(); return G(n); } }").Single(f => f.Name == "C.F").Broken.Select(b => b.Promise));
    [Fact] public void A_law_only_speaks_where_a_call_is_allowed() => Assert.All(Bench.Check("using Uphold; using static Uphold.Promise; static class C { static int G(int n) { Requires(n > 0); return n; } [Law] static bool L(int n) => G(n) > 0; }"), f => Assert.Equal(Status.Kept, f.Status));
    [Fact] public void A_method_that_calls_itself_registers_once() => Kept("static class C { static int Sum(int n) { Requires(n >= 0 && n < 50); Ensures((int r) => r == Before(n) * (Before(n) + 1) / 2); return n == 0 ? 0 : n + Sum(n - 1); } }");
    [Fact] public void An_iterator_is_read_to_the_end() => Assert.Equal(["sorted"], Rules("static class C { static IEnumerable<int> F(int n) { Requires(n >= 0 && n < 9); Ensures((IEnumerable<int> r) => r.SequenceEqual(r.Order()), \"sorted\"); for (var i = n; i > 0; i--) yield return i; } }"));
    [Fact] public void An_async_method_is_run() => Assert.Equal(["doubles"], Rules("static class C { static async Task<int> F(Func<Task<int>> get) { Ensures((int r) => r == 0, \"doubles\"); return await get() * 2; } }"));
    [Fact] public void An_instance_method() => Assert.Equal(["later"], Rules("sealed record Day(int N) { public Day Next() { Ensures((Day r) => r.N > N, \"later\"); return new(N < 0 ? N : N + 1); } }"));
    [Fact] public void Debug_Assert_is_a_promise() => Assert.Equal(["halfway"], Rules("static class C { static int F(int n) { Total(); System.Diagnostics.Debug.Assert(n < 3, \"halfway\"); return n; } }"));
    [Fact] public void A_generic_method_is_tried_with_whole_numbers() => Assert.Equal(["same items"], Rules("static class C { static List<T> F<T>(List<T> xs) { Ensures((List<T> r) => r.Count == xs.Count, \"same items\"); return xs.Distinct().ToList(); } }"));
    [Fact] public void A_loop_that_never_ends() => Assert.Contains("finishes", Rules("static class C { static int F(int n) { Total(); while (n == 5) { } return n; } }"));

    [Fact] public void Files_are_never_touched()
    {
        var path = Path.Combine(Path.GetTempPath(), $"uphold-{Guid.NewGuid():N}");
        Assert.Contains("files", Left($"static class C {{ static void Save(string s) => File.WriteAllText(@\"{path}\", s); static int F(string s) {{ Total(); if (s == \"a\") Save(s); return 1; }} }}"));
        Assert.False(File.Exists(path));
    }

    [Fact] public void Files_behind_an_interface_are_seen_too() => Assert.Contains("files", Left("interface IOut { void Put(string s); } class Disk : IOut { public void Put(string s) => File.AppendAllText(\"x\", s); } static class C { static int F(string s) { Total(); IOut o = new Disk(); o.Put(s); return 1; } }"));
    [Fact] public void The_network_is_never_used() => Assert.Contains("network", Left("static class C { static async Task<string> F(string s) { Total(); using var c = new System.Net.Http.HttpClient(); return await c.GetStringAsync(s); } }"));
    [Fact] public void A_client_with_a_handler_of_its_own_isnt_the_network() => Kept("class Fake : System.Net.Http.HttpMessageHandler { protected override Task<System.Net.Http.HttpResponseMessage> SendAsync(System.Net.Http.HttpRequestMessage r, CancellationToken c) => Task.FromResult(new System.Net.Http.HttpResponseMessage { Content = new System.Net.Http.StringContent(\"ok\") }); } static class C { static async Task<string> F(int n) { Ensures((string r) => r == \"ok\"); using var c = new System.Net.Http.HttpClient(new Fake()); return await c.GetStringAsync(\"http://a.example/\"); } }");
    [Fact] public void A_client_that_someone_hands_in_could_be_the_network() => Assert.Equal(Status.NotChecked, One("static class C { static async Task<string> F(System.Net.Http.HttpClient c) { Total(); return await c.GetStringAsync(\"http://a.example/\"); } }").Status);
    [Fact] public void A_function_that_is_only_stored_doesnt_count() => Kept("class Box { public readonly Lazy<string> Text = new(() => File.ReadAllText(\"x\")); public int N = 1; } static class C { static int F(int n) { Total(); return new Box().N; } }");
    [Fact] public void A_stored_function_counts_once_its_kind_is_run() => Assert.Contains("files", Left("class Box { public readonly Lazy<string> Text = new(() => File.ReadAllText(\"x\")); } static class C { static int F(int n) { Total(); return new Box().Text.Value.Length; } }"));
    [Fact] public void And_when_it_goes_through_a_variable() => Assert.Contains("files", Left("static class C { static int F(int n) { Total(); Func<int, string> f = _ => File.ReadAllText(\"x\"); return n == 1 ? f(n).Length : 0; } }"));
    [Fact] public void And_when_the_framework_runs_it() => Assert.Contains("files", Left("static class C { static int F(int[] xs) { Total(); return xs.Select(x => File.ReadAllText(\"x\")).Count(); } }"));
    [Fact] public void And_when_an_event_raises_it() => Assert.Contains("files", Left("class Bell { public event Action? Rung; public void Ring() => Rung?.Invoke(); } static class C { static int F(int n) { Total(); var b = new Bell(); b.Rung += () => File.Delete(\"x\"); b.Ring(); return n; } }"));
    [Fact] public void Making_an_argument_never_touches_files()
    {
        var path = Path.Combine(Path.GetTempPath(), $"uphold-{Guid.NewGuid():N}");
        Left($"public class Log {{ public Log() => File.WriteAllText(@\"{path}\", \"\"); public int N => 1; }} static class C {{ static int F(Log log) {{ Total(); return log.N; }} }}");
        Assert.False(File.Exists(path));
    }
    [Fact] public void An_exception_that_wraps_another_shows_both() => Assert.Contains("It was FormatException", One("static class Set { public static readonly int N = int.Parse(\"x\"); } static class C { static int F(int n) { Total(); return Set.N; } }").Broken[0].Message);
    [Fact] public void Arrays_and_open_types_are_written_as_in_the_code() => Assert.Equal("C.L(typeof(int[,]), typeof(Dictionary<,>))", One("static class C { [Law] static bool L([Given(typeof(int[,]))] Type a, [Given(typeof(Dictionary<,>))] Type b) => a == b; }").Broken[0].Given);
    [Fact] public void A_law_keeps_its_own_name() => Assert.Equal("C.get_is_short", One("static class C { [Law] static bool get_is_short(int n) => true; }").Name);

    [Fact] public void Something_to_do_never_passes() => Assert.Contains("rounding", Left("static class C { static int F(int n) { Todo(\"say what rounding does\"); return n; } }"));
    [Fact] public void No_allowed_case_never_passes() => Assert.Contains("no case", Left("static class C { static int F(int n) { Requires(n > 5 && n < 5); return n; } }"));
    [Fact] public void A_type_it_cant_make_never_passes() => Assert.Contains("stack", Left("static class C { static int F(ReadOnlySpan<char> s) { Total(); return s.Length; } }"));
    [Fact] public void Nothing_found_is_not_a_pass() => Assert.Equal(2, Report.ExitCode([]));

    [Fact] public void Touches_allows_what_it_says() => Kept("static class C { static bool F(DateTime t) { Touches(Effect.Clock); return DateTime.Now > t; } }");
    [Fact] public void Touches_sees_chance_in_a_helper() => Assert.Equal(["touches"], Rules("static class C { static int Dice() => Random.Shared.Next(6); static int F(int n) { Touches(Effect.Clock); return n + Dice(); } }"));

    [Fact] public void About_can_say_when_it_throws() => Assert.Equal(["throws"], Rules("static class C { public static int F(int n) => n < 2 ? throw new ArgumentException(\"n\") : n; [Promises] static void P() => About((int n) => C.F(n)).Throws<ArgumentException>(n => n < 1); }"));
    [Fact] public void About_can_list_its_cases() => Assert.Equal(["fits"], Rules("static class C { public static string F(string s) => s.ToUpperInvariant(); [Promises] static void P() => About(([Given(\"\", \"ß\", \"ŉ\", \"ok\")] string s) => C.F(s)).Ensures((s, r) => r != \"OK\", \"fits\"); }"));
    [Fact] public void About_every_value_of_a_type() => Assert.Equal(["forwards"], Rules("public class Span { public int A; public int B; public Span(int a, int b) { if (a > b) throw new ArgumentException(\"a\"); (A, B) = (a, b); } public void Move(int n) => A += n; } static class C { [Promises] static void P() => AboutEvery<Span>().Keeps(s => s.A <= s.B, \"forwards\"); }"));
    [Fact] public void GivenFrom_makes_a_fresh_value_each_time() => Kept("static class C { static List<int>[] Lists => [[1], [2, 3]]; [Law] static bool L([GivenFrom(nameof(Lists))] List<int> xs) { var n = xs.Count; xs.Clear(); return n > 0; } }");

    [Theory]
    [InlineData("equality", "class V(int n) { int N => n; public override bool Equals(object? o) => o is V v && v.N <= N; public override int GetHashCode() => 1; }")]
    [InlineData("hash", "class V(int n) { int N => n; public override bool Equals(object? o) => o is V v && v.N % 2 == N % 2; public override int GetHashCode() => N; }")]
    [InlineData("order", "class V(int n) : IComparable<V> { int N => n; public int CompareTo(V? o) => o is null ? 1 : N == 1 && o.N == 2 ? 1 : N.CompareTo(o.N); }")]
    public void Lawful_finds_each_kind(string rule, string code) => Assert.Contains(rule, Rules("[Lawful] " + code));

    [Fact] public void A_plain_record_is_lawful() => Kept("[Lawful] public sealed record V(int A, string B);");

    [Fact]
    public void One_odd_promise_doesnt_cost_the_rest()
    {
        var found = Bench.Check("using static Uphold.Promise; static class C { static int F(int n) { Ensures((string r) => true); return n; } static int G(int n) { Total(); return n; } }");
        Assert.Equal(Status.Kept, found.Single(f => f.Name == "C.G").Status);
        Assert.NotEqual(Status.Kept, found.Single(f => f.Name == "C.F").Status);
    }

    [Fact]
    public void The_report_is_sarif_with_the_shared_fields()
    {
        var found = Bench.Check("using static Uphold.Promise; static class C { static int F(int n) { Ensures((int r) => r > n, \"grows\"); return n; } static int G(int n) { Total(); return n; } static int H(int n) { Todo(\"x\"); return n; } }");
        var run = JsonDocument.Parse(JsonSerializer.Serialize(Report.Sarif(found))).RootElement.GetProperty("runs")[0];
        var bases = run.GetProperty("results").EnumerateArray().ToDictionary(r => r.GetProperty("ruleId").GetString()!, r => r.GetProperty("properties").GetProperty("basis").GetString());
        Assert.Equal("a case that breaks it", bases["grows"]);
        Assert.Equal("checked", bases["kept"]);
        Assert.Equal("not checked", bases["not checked"]);
        Assert.Equal(1, Report.ExitCode(found));
    }
}
