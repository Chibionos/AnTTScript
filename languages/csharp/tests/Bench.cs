using System.Collections.Immutable;
using System.Reflection;
using System.Runtime.CompilerServices;
using Microsoft.CodeAnalysis;
using Microsoft.CodeAnalysis.CSharp;
using Microsoft.CodeAnalysis.Diagnostics;
using Microsoft.CodeAnalysis.Emit;
using Uphold.Analyzers;
using Uphold.Testing;

namespace Uphold.Tests;

/// <summary>Compiles a piece of C# in memory, for the build's rules and for the checker.</summary>
internal static class Bench
{
    private const string Usings = "global using System; global using System.Collections.Generic; global using System.Linq; global using System.IO; global using System.Threading; global using System.Threading.Tasks;";
    private static readonly MetadataReference[] References = ((string)AppContext.GetData("TRUSTED_PLATFORM_ASSEMBLIES")!).Split(Path.PathSeparator)
        .Where(p => Path.GetFileName(p) is var n && (n.StartsWith("System.", StringComparison.Ordinal) || n is "netstandard.dll" or "mscorlib.dll" or "Uphold.dll")).Select(p => (MetadataReference)MetadataReference.CreateFromFile(p)).ToArray();

    public static string Examples([CallerFilePath] string here = "") => Path.Combine(Path.GetDirectoryName(here)!, "..", "examples");

    public static CSharpCompilation Compile(string code, string path = "Code.cs", params MetadataReference[] more)
    {
        var options = new CSharpParseOptions(LanguageVersion.Latest, preprocessorSymbols: ["DEBUG"]);
        var made = CSharpCompilation.Create($"Case{Guid.NewGuid():N}", [CSharpSyntaxTree.ParseText(Usings, options, encoding: System.Text.Encoding.UTF8), CSharpSyntaxTree.ParseText(code, options, path, System.Text.Encoding.UTF8)], [.. References, .. more],
            new(OutputKind.DynamicallyLinkedLibrary, nullableContextOptions: NullableContextOptions.Enable, optimizationLevel: OptimizationLevel.Debug));
        var errors = made.GetDiagnostics().Where(d => d.Severity == DiagnosticSeverity.Error).ToList();
        return errors.Count == 0 ? made : throw new InvalidOperationException(string.Join("\n", errors));
    }

    /// <summary>What the build says.</summary>
    public static List<Diagnostic> Build(string code)
    {
        var made = Compile(code).WithAnalyzers([new UpholdAnalyzer()], new CompilationWithAnalyzersOptions(new([]), null, true, false));
        var all = made.GetAllDiagnosticsAsync().GetAwaiter().GetResult();
        Assert.DoesNotContain(all, d => d.Id == "AD0001");
        return all.Where(d => d.Id.StartsWith("UPH", StringComparison.Ordinal)).OrderBy(d => d.Location.SourceSpan.Start).ToList();
    }

    public static Assembly Load(CSharpCompilation made)
    {
        using var file = new MemoryStream();
        var done = made.Emit(file, options: new EmitOptions(debugInformationFormat: DebugInformationFormat.Embedded));
        Assert.True(done.Success);
        return Assembly.Load(file.ToArray());
    }

    /// <summary>What the checker finds.</summary>
    public static List<Found> Check(string code, Settings? settings = null)
    {
        var targets = Checker.Targets(Load(Compile(code)));
        return Checker.Check(targets, settings ?? new Settings { ForOne = 2 }).ToList();
    }
}
