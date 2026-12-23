using System.Diagnostics;
using System.Reflection;
using System.Reflection.Metadata;
using System.Text;
using Microsoft.CodeAnalysis;
using Microsoft.CodeAnalysis.CSharp;
using Microsoft.CodeAnalysis.CSharp.Syntax;
using Uphold.Testing;

namespace Uphold.Tool;

/// <summary>
/// Would the promises notice if the code were wrong? Changes one small thing at a time, builds the project again in
/// memory, and runs its promises. A change that nothing notices shows what they leave open.
/// </summary>
internal static class Strength
{
    private sealed record Change(string File, int Line, string Name, string What, SyntaxTree Tree, SyntaxTree Changed);

    private static readonly Dictionary<SyntaxKind, (SyntaxKind To, SyntaxKind Token)> Swaps = new()
    {
        [SyntaxKind.LessThanExpression] = (SyntaxKind.LessThanOrEqualExpression, SyntaxKind.LessThanEqualsToken), [SyntaxKind.LessThanOrEqualExpression] = (SyntaxKind.LessThanExpression, SyntaxKind.LessThanToken),
        [SyntaxKind.GreaterThanExpression] = (SyntaxKind.GreaterThanOrEqualExpression, SyntaxKind.GreaterThanEqualsToken), [SyntaxKind.GreaterThanOrEqualExpression] = (SyntaxKind.GreaterThanExpression, SyntaxKind.GreaterThanToken),
        [SyntaxKind.EqualsExpression] = (SyntaxKind.NotEqualsExpression, SyntaxKind.ExclamationEqualsToken), [SyntaxKind.NotEqualsExpression] = (SyntaxKind.EqualsExpression, SyntaxKind.EqualsEqualsToken),
        [SyntaxKind.AddExpression] = (SyntaxKind.SubtractExpression, SyntaxKind.MinusToken), [SyntaxKind.SubtractExpression] = (SyntaxKind.AddExpression, SyntaxKind.PlusToken),
        [SyntaxKind.MultiplyExpression] = (SyntaxKind.AddExpression, SyntaxKind.PlusToken), [SyntaxKind.DivideExpression] = (SyntaxKind.MultiplyExpression, SyntaxKind.AsteriskToken), [SyntaxKind.ModuloExpression] = (SyntaxKind.DivideExpression, SyntaxKind.SlashToken),
        [SyntaxKind.LogicalAndExpression] = (SyntaxKind.LogicalOrExpression, SyntaxKind.BarBarToken), [SyntaxKind.LogicalOrExpression] = (SyntaxKind.LogicalAndExpression, SyntaxKind.AmpersandAmpersandToken),
    };

    /// <summary>Runs in a process of its own for each stretch, since a change can make code that takes the process down.</summary>
    public static int Run(string file, string? promises, string? only)
    {
        var (seen, missed) = (0, 0);
        void Going() { if (!Console.IsErrorRedirected) Console.Error.Write($"\r{seen} changes tried, {missed} not noticed "); }
        for (var from = 0; ;)
        {
            var start = new ProcessStartInfo(Environment.ProcessPath!) { RedirectStandardOutput = true, RedirectStandardError = true, StandardOutputEncoding = Encoding.UTF8 };
            if (Path.GetFileNameWithoutExtension(Environment.ProcessPath) == "dotnet") start.ArgumentList.Add(typeof(Program).Assembly.Location);
            foreach (var a in new[] { "changes", file, "--from", $"{from}", "--with", promises ?? file }) start.ArgumentList.Add(a);
            if (only is not null) { start.ArgumentList.Add("--only"); start.ArgumentList.Add(only); }
            using var child = Process.Start(start)!;
            var errors = child.StandardError.ReadToEndAsync();
            while (child.StandardOutput.ReadLine() is { } line)
            {
                if (!line.StartsWith('\u0001')) continue;
                from++;
                seen++;
                if (line.StartsWith("\u0001missed", StringComparison.Ordinal)) { missed++; Console.WriteLine(line[7..]); }
                Going();
            }
            child.WaitForExit();
            if (child.ExitCode == 0) break;
            if (child.ExitCode == 2) { Console.Error.WriteLine(errors.Result.Trim()); return 2; }
            from++; // the change took the process down, which nobody misses
            seen++;
        }
        Console.WriteLine($"\n{seen - missed} of {seen} small changes noticed");
        return missed == 0 && seen > 0 ? 0 : 1;
    }

    public static int Changes(string file, string promises, int from, string? only)
    {
        var said = new StreamWriter(Console.OpenStandardOutput(), new UTF8Encoding(false)) { AutoFlush = true };
        var compiled = Again(file);
        if (compiled.GetDiagnostics().FirstOrDefault(d => d.Severity == DiagnosticSeverity.Error) is { } wrong)
        {
            Console.Error.WriteLine($"couldn't build {Path.GetFileName(file)} again from its source: {wrong}");
            return 2;
        }
        var settings = new Settings { Cases = 1000, Larger = 50, Seconds = 2, ForOne = 1 };
        List<Target> Targets(Assembly a) => Checker.Targets(a);
        HashSet<string> sound = [];
        foreach (var f in Checker.Check(Targets(Load(compiled, file, promises)!), settings)) if (f.Status == Status.Kept) sound.Add($"{f.Kind} {f.Name}");
        foreach (var change in All(compiled, only).Skip(from))
        {
            var assembly = Load(compiled.ReplaceSyntaxTree(change.Tree, change.Changed), file, promises);
            if (assembly is null) { said.WriteLine("\u0001unbuilt"); continue; }
            // The promises in its own file, or all of them when it has none there.
            var targets = Targets(assembly).OrderBy(t => t.Name == change.Name ? 0 : 1).ToList();
            var near = targets.Any(t => t.File == change.File);
            var noticed = Checker.Check(targets, settings, t => (!near || t.File == change.File) && sound.Contains($"{t.Kind} {t.Name}")).Any(f => f.Status != Status.Kept);
            said.WriteLine(noticed ? "\u0001noticed" : $"\u0001missed{Path.GetRelativePath(Environment.CurrentDirectory, change.File)}:{change.Line}  {change.What}");
        }
        Environment.Exit(0);
        return 0;
    }

    private static Assembly? Load(CSharpCompilation compiled, string file, string promises)
    {
        using var made = new MemoryStream();
        if (!compiled.Emit(made, options: new(debugInformationFormat: Microsoft.CodeAnalysis.Emit.DebugInformationFormat.Embedded)).Success) return null;
        var near = new Beside(promises, compiled.AssemblyName, made.ToArray());
        return file == promises ? near.LoadFromStream(new MemoryStream(made.ToArray())) : near.LoadFromAssemblyPath(promises);
    }

    /// <summary>The project as it was compiled: its options and its files are named in the debug information.</summary>
    private static CSharpCompilation Again(string file)
    {
        var assembly = new Beside(file).LoadFromAssemblyPath(file);
        var pdb = Sources.Reader(assembly) ?? throw new FileNotFoundException($"no debug information beside {file}");
        var options = new Dictionary<string, string>();
        foreach (var info in pdb.GetCustomDebugInformation(EntityHandle.ModuleDefinition).Select(pdb.GetCustomDebugInformation).Where(i => pdb.GetGuid(i.Kind) == new Guid("B5FEEC05-8CD0-4A83-96DA-466284BB4BD8")))
        {
            var words = Encoding.UTF8.GetString(pdb.GetBlobBytes(info.Value)).Split('\0');
            for (var i = 0; i + 1 < words.Length; i += 2) options[words[i]] = words[i + 1];
        }
        var written = pdb.Documents.Select(d => pdb.GetString(pdb.GetDocument(d).Name)).Where(p => File.Exists(p) && !p.Contains("/obj/", StringComparison.Ordinal) && !p.Contains(@"\obj\", StringComparison.Ordinal)).ToList();
        var home = Path.GetDirectoryName(written.FirstOrDefault() ?? file);
        while (home is not null && Directory.GetFiles(home, "*.csproj").Length == 0) home = Path.GetDirectoryName(home);
        if (home is null) throw new FileNotFoundException("no project beside the source files");
        // Another project in a folder of its own, as a test project may be, isn't part of this one.
        bool Built(string p)
        {
            for (var at = Path.GetDirectoryName(p); at is not null && at != home; at = Path.GetDirectoryName(at)) if (Directory.GetFiles(at, "*.csproj").Length > 0) return true;
            return Path.GetRelativePath(home, p).Split('/', '\\')[0] is "bin" or "obj";
        }
        var globals = Directory.Exists(Path.Combine(home, "obj")) ? Directory.GetFiles(Path.Combine(home, "obj"), "*.GlobalUsings.g.cs", SearchOption.AllDirectories).Take(1) : [];
        var files = Directory.GetFiles(home, "*.cs", SearchOption.AllDirectories).Where(p => !Built(p)).Concat(globals).Distinct();
        var parse = new CSharpParseOptions(LanguageVersionFacts.TryParse(options.GetValueOrDefault("language-version"), out var v) ? v : LanguageVersion.Latest, preprocessorSymbols: options.GetValueOrDefault("define")?.Split(',') ?? ["DEBUG"]);
        var references = ((string)AppContext.GetData("TRUSTED_PLATFORM_ASSEMBLIES")!).Split(Path.PathSeparator).Where(p => Path.GetDirectoryName(p) != AppContext.BaseDirectory.TrimEnd('/', '\\')).Concat(Directory.GetFiles(Path.GetDirectoryName(file)!, "*.dll").Where(p => p != file))
            .GroupBy(Path.GetFileName).Select(g => g.Last()).Where(Managed).Select(p => MetadataReference.CreateFromFile(p));
        return CSharpCompilation.Create(assembly.GetName().Name, files.Select(p => CSharpSyntaxTree.ParseText(File.ReadAllText(p), parse, p, Encoding.UTF8)), references,
            new(OutputKind.DynamicallyLinkedLibrary, nullableContextOptions: NullableContextOptions.Enable, optimizationLevel: OptimizationLevel.Debug, allowUnsafe: options.ContainsKey("unsafe"), checkOverflow: options.ContainsKey("checked")));
    }

    private static bool Managed(string p) { try { AssemblyName.GetAssemblyName(p); return true; } catch (BadImageFormatException) { return false; } }

    private static IEnumerable<Change> All(CSharpCompilation compiled, string? only)
    {
        foreach (var tree in compiled.SyntaxTrees)
        {
            var root = tree.GetRoot();
            var model = compiled.GetSemanticModel(tree);
            foreach (var node in root.DescendantNodes().Where(n => n is ExpressionSyntax or ExpressionStatementSyntax))
            {
                if (node.FirstAncestorOrSelf<MemberDeclarationSyntax>(m => m is BaseMethodDeclarationSyntax or BasePropertyDeclarationSyntax) is not { } member) continue;
                if (member.AttributeLists.SelectMany(a => a.Attributes).Any(a => a.Name.ToString() is "Law" or "Keeps" or "Promises")) continue;
                if (node.AncestorsAndSelf().Any(a => a is InvocationExpressionSyntax i && model.GetSymbolInfo(i).Symbol is { ContainingNamespace.Name: "Uphold" } || a is ThrowExpressionSyntax or ThrowStatementSyntax)) continue;
                if (node is ExpressionStatementSyntax { Expression: InvocationExpressionSyntax said } && model.GetSymbolInfo(said).Symbol is { ContainingNamespace.Name: "Uphold" }) continue;
                var name = $"{model.GetDeclaredSymbol(member)?.ContainingType?.Name}.{(member as MethodDeclarationSyntax)?.Identifier.Text}";
                if (only is not null && !name.Contains(only, StringComparison.OrdinalIgnoreCase)) continue;
                SyntaxNode? other = node switch
                {
                    BinaryExpressionSyntax b when Swaps.TryGetValue(b.Kind(), out var to) => SyntaxFactory.BinaryExpression(to.To, b.Left, SyntaxFactory.Token(to.Token).WithTriviaFrom(b.OperatorToken), b.Right).WithTriviaFrom(b),
                    LiteralExpressionSyntax { Token.Value: int n } l when n != int.MaxValue => l.WithToken(SyntaxFactory.Literal(n + 1)).WithTriviaFrom(l),
                    LiteralExpressionSyntax l when l.IsKind(SyntaxKind.TrueLiteralExpression) => SyntaxFactory.LiteralExpression(SyntaxKind.FalseLiteralExpression).WithTriviaFrom(l),
                    LiteralExpressionSyntax l when l.IsKind(SyntaxKind.FalseLiteralExpression) => SyntaxFactory.LiteralExpression(SyntaxKind.TrueLiteralExpression).WithTriviaFrom(l),
                    PrefixUnaryExpressionSyntax p when p.IsKind(SyntaxKind.LogicalNotExpression) => p.Operand.WithTriviaFrom(p),
                    ExpressionStatementSyntax { Expression: InvocationExpressionSyntax } s => SyntaxFactory.EmptyStatement().WithTriviaFrom(s),
                    _ => null,
                };
                if (other is null) continue;
                yield return new(tree.FilePath, tree.GetLineSpan(node.Span).StartLinePosition.Line + 1, name, $"{node.ToString().ReplaceLineEndings(" ")}  ->  {(other is EmptyStatementSyntax ? "nothing" : other.ToString())}", tree, tree.WithRootAndOptions(root.ReplaceNode(node, other), tree.Options));
            }
        }
    }
}
