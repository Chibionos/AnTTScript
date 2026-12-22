using Uphold.Testing;

namespace Uphold.Tests;

/// <summary>Each example keeps its promises, and its broken twin is refused by the rule it's about.</summary>
public class ExampleTests
{
    /// <summary>The rule each broken twin breaks, and whether the build sees it too.</summary>
    private static readonly Dictionary<string, (string Rule, bool InTheBuild)> Broken = new()
    {
        ["Average"] = ("reads it once", true), ["Booking"] = ("EndsAfterItStarts", true), ["Inbox"] = ("the newest", true), ["Money"] = ("hash", false),
        ["NextPage"] = ("doesn't crash", true), ["PageCount"] = ("shrinks", true), ["PortSetting"] = ("total", true), ["QueryText"] = ("law", true),
        ["Recent"] = ("NoRepeats", true), ["Retry"] = ("at most three", false), ["SaveNote"] = ("says nothing", false), ["Slug"] = ("tidy", false),
        ["SplitBill"] = ("adds up", true), ["StillGood"] = ("touches", true), ["TickAll"] = ("all or none", true), ["WithDefaults"] = ("changes", true), ["Withdraw"] = ("throws", true),
    };

    public static IEnumerable<object[]> Names => Broken.Keys.Select(n => new object[] { n });
    private static string Read(string side, string name) => File.ReadAllText(Path.Combine(Bench.Examples(), side, name + ".cs"));

    [Fact]
    public void Every_example_has_a_twin_and_a_test()
    {
        foreach (var side in new[] { "Kept", "Broken" })
            Assert.Equal(Broken.Keys.Order(), Directory.GetFiles(Path.Combine(Bench.Examples(), side), "*.cs").Select(Path.GetFileNameWithoutExtension).Order());
    }

    [Theory, MemberData(nameof(Names))]
    public void The_checker_keeps_the_good_one(string name)
    {
        var found = Bench.Check(Read("Kept", name));
        Assert.NotEmpty(found);
        Assert.All(found, f => Assert.True(f.Status == Status.Kept, Report.Text([f])));
    }

    [Theory, MemberData(nameof(Names))]
    public void The_checker_refuses_the_broken_one(string name) => Assert.Contains(Bench.Check(Read("Broken", name)).SelectMany(f => f.Broken), b => b.Promise == Broken[name].Rule);

    [Theory, MemberData(nameof(Names))]
    public void The_build_takes_the_good_one(string name) => Assert.DoesNotContain(Bench.Build(Read("Kept", name)), d => d.Id != "UPH100");

    [Theory, MemberData(nameof(Names))]
    public void The_build_stops_on_the_broken_one_or_says_it_left_it(string name)
    {
        var said = Bench.Build(Read("Broken", name));
        if (Broken[name].InTheBuild) Assert.Contains(said, d => d.Severity == Microsoft.CodeAnalysis.DiagnosticSeverity.Error && (d.Id == "UPH002" ? "touches" : d.GetMessage().Split('"')[1]) == Broken[name].Rule);
        else Assert.DoesNotContain(said, d => d.Severity == Microsoft.CodeAnalysis.DiagnosticSeverity.Error);
    }

    /// <summary>How a team would use it: every promise of a project is a test.</summary>
    public static IEnumerable<object[]> All => Promised.In(typeof(Bill)).Select(p => new object[] { p });

    [Theory, MemberData(nameof(All))]
    public void Kept(Promised promised) => promised.Holds();
}
