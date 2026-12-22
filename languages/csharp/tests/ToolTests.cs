using System.Diagnostics;
using Microsoft.CodeAnalysis.Emit;

namespace Uphold.Tests;

/// <summary>The command line, on real files.</summary>
public class ToolTests
{
    private static readonly string Tool = Path.Combine(Bench.Examples(), "..", "src", "Uphold.Tool", "bin", "Debug", "net8.0", "uphold-check.dll");
    private static readonly string Kept = typeof(Bill).Assembly.Location;

    private static (int Code, string Text) Run(params string[] args)
    {
        using var p = Process.Start(new ProcessStartInfo("dotnet", [Tool, .. args]) { RedirectStandardOutput = true, RedirectStandardError = true })!;
        var errors = p.StandardError.ReadToEndAsync();
        var text = p.StandardOutput.ReadToEnd();
        p.WaitForExit();
        return (p.ExitCode, text + errors.Result);
    }

    private static string Built(string code, bool debug = true)
    {
        var folder = Directory.CreateTempSubdirectory("uphold").FullName;
        File.Copy(typeof(Promise).Assembly.Location, Path.Combine(folder, "Uphold.dll"));
        var file = Path.Combine(folder, "Built.dll");
        var made = Bench.Compile("using Uphold; using static Uphold.Promise;\n" + code);
        if (!debug) made = made.WithOptions(made.Options.WithOptimizationLevel(Microsoft.CodeAnalysis.OptimizationLevel.Release));
        using var to = File.Create(file);
        Assert.True(made.WithAssemblyName("Built").Emit(to, options: new EmitOptions(debugInformationFormat: DebugInformationFormat.Embedded)).Success);
        return file;
    }

    [Fact]
    public void A_full_stack_is_a_break_and_the_rest_still_runs()
    {
        var (code, text) = Run("check", Built("static class C { static int A(int n) { Total(); return n == 3 ? A(n) + 1 : 0; } static int B(int n) { Total(); return n; } }"));
        Assert.Equal(1, code);
        Assert.Contains("until the stack was full", text);
        Assert.Contains("given C.A(3)", text);
        Assert.Contains("1 kept, 1 broken, 0 not checked", text);
    }

    [Fact]
    public void A_release_build_is_never_a_pass()
    {
        var (code, text) = Run("check", Built("static class C { static int A(int n) { Total(); return n; } }", debug: false));
        Assert.Equal(2, code);
        Assert.Contains("Release", text);
    }

    [Fact]
    public void The_examples_pass_and_leave_a_report()
    {
        var sarif = Path.GetTempFileName();
        var (code, text) = Run("check", Kept, "--only", "Bill", "--sarif", sarif);
        Assert.True(code == 0, text);
        Assert.Contains("\"2.1.0\"", File.ReadAllText(sarif));
    }

    [Fact]
    public void Strength_shows_what_nobody_notices()
    {
        var (_, text) = Run("strength", Kept, "--only", "Coupon");
        Assert.Contains("now < expires  ->  now <= expires", text);
        Assert.Contains("0 of 1 small changes noticed", text);
        Assert.Contains("of", Run("strength", Kept, "--only", "Withdraw").Text);
    }
}
