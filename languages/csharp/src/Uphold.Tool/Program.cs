using System.Diagnostics;
using System.Reflection;
using System.Runtime.Loader;
using System.Text;
using System.Text.Json;
using Uphold.Testing;

namespace Uphold.Tool;

internal static class Program
{
    private const string Help = """
        uphold check FILE.dll...      tries to break every promise in these assemblies
        uphold strength FILE.dll      changes the code a little at a time, to see what the promises notice

          --only TEXT     only what has this in its name
          --with FILE     for strength: the assembly with the promises, when they aren't in the same one
          --sarif FILE    also writes a SARIF report
          --cases N       small cases for each method, 5000 if you don't say
          --quiet         leaves out what was kept
        """;

    private static readonly JsonSerializerOptions Json = new() { IncludeFields = true, WriteIndented = false };

    private static int Main(string[] args)
    {
        string? Option(string name) => Array.IndexOf(args, name) is >= 0 and var at && at + 1 < args.Length ? args[at + 1] : null;
        var valued = new[] { "--only", "--sarif", "--cases", "--from", "--trace", "--with" };
        var files = args.Skip(1).Where((a, i) => !a.StartsWith("--", StringComparison.Ordinal) && !valued.Contains(args[i])).ToList();
        if (args.Length == 0 || files.Count == 0 || args[0] is not ("check" or "strength" or "child" or "changes")) { Console.WriteLine(Help); return args.Length == 0 || args.Contains("--help") ? 0 : 2; }
        if (files.FirstOrDefault(f => !File.Exists(f)) is { } missing) { Console.Error.WriteLine($"there's no file {missing}"); return 2; }
        var settings = new Settings { Cases = int.TryParse(Option("--cases"), out var n) ? n : 5_000 };
        var only = Option("--only");
        if (args[0] == "child") return Child(files[0], int.Parse(Option("--from")!), Option("--trace")!, only, settings);
        if (args[0] == "strength") return Strength.Run(Path.GetFullPath(files[0]), Option("--with") is { } with ? Path.GetFullPath(with) : null, only);
        if (args[0] == "changes") return Strength.Changes(files[0], Option("--with")!, int.Parse(Option("--from")!), only);

        var found = files.SelectMany(f => InChildren(Path.GetFullPath(f), only, settings)).ToList();
        Console.WriteLine(Report.Text(found, args.Contains("--quiet")));
        if (Option("--sarif") is { } sarif) File.WriteAllText(sarif, JsonSerializer.Serialize(Report.Sarif(found), new JsonSerializerOptions { WriteIndented = true }));
        return Report.ExitCode(found);
    }

    /// <summary>
    /// Runs the cases in a process of their own. .NET can't catch a full stack, so when a case takes the process
    /// down, that's a break, and the next process goes on after it.
    /// </summary>
    private static List<Found> InChildren(string file, string? only, Settings settings)
    {
        var found = new List<Found>();
        var trace = Path.GetTempFileName();
        try
        {
            for (var from = 0; ;)
            {
                File.WriteAllText(trace, "");
                var start = new ProcessStartInfo(Environment.ProcessPath!) { RedirectStandardOutput = true, RedirectStandardError = true, StandardOutputEncoding = Encoding.UTF8 };
                if (Path.GetFileNameWithoutExtension(Environment.ProcessPath) == "dotnet") start.ArgumentList.Add(typeof(Program).Assembly.Location);
                foreach (var a in new[] { "child", file, "--from", $"{from}", "--trace", trace, "--cases", $"{settings.Cases}" }) start.ArgumentList.Add(a);
                if (only is not null) { start.ArgumentList.Add("--only"); start.ArgumentList.Add(only); }
                using var child = Process.Start(start)!;
                var errors = child.StandardError.ReadToEndAsync();
                while (child.StandardOutput.ReadLine() is { } line)
                    if (line.StartsWith("\u0001", StringComparison.Ordinal)) { found.Add(JsonSerializer.Deserialize<Found>(line.AsSpan(1), Json)!); from++; }
                child.WaitForExit();
                if (child.ExitCode == 0) return found;
                var last = File.ReadAllText(trace).Split('\u0001');
                if (last.Length < 5) { found.Add(Found.Of("assembly", "assembly", Path.GetFileName(file), 0, errors.Result.Split('\n')[0], null)); return found; }
                var full = errors.Result.Contains("Stack overflow", StringComparison.Ordinal);
                found.Add(Found.Of(last[0], last[1], last[2], int.Parse(last[3]), "", new("finishes", full ? "it called itself until the stack was full" : $"it took the whole process down: {errors.Result.Split('\n')[0]}") { Given = last[4] }));
                from++;
            }
        }
        finally { File.Delete(trace); }
    }

    private static int Child(string file, int from, string trace, string? only, Settings settings)
    {
        var said = new StreamWriter(Console.OpenStandardOutput(), new UTF8Encoding(false)) { AutoFlush = true };
        Console.SetOut(TextWriter.Null);
        void Say(Found f) => said.WriteLine("\u0001" + JsonSerializer.Serialize(f, Json));
        var assembly = new Beside(file).LoadFromAssemblyPath(file);
        if (Promised.Gone(assembly) is { } gone)
        {
            if (from == 0) Say(Found.Of("promises", "assembly", file, 0, gone, null));
            Environment.Exit(0);
        }
        using var last = new FileStream(trace, FileMode.Create, FileAccess.Write, FileShare.ReadWrite, 1);
        var targets = Checker.Targets(assembly).ToList();
        var wanted = targets.Where(t => only is null || t.Name.Contains(only, StringComparison.OrdinalIgnoreCase)).Skip(from).ToList();
        var keepers = new Checker.Keepers(targets);
        foreach (var target in wanted)
        {
            var head = $"{target.Name}\u0001{target.Kind}\u0001{target.File}\u0001{target.Line}\u0001";
            Say(Checker.Check(target, keepers, settings with
            {
                Before = text =>
                {
                    last.SetLength(0);
                    last.Write(Encoding.UTF8.GetBytes(head + text));
                },
            }));
        }
        Environment.Exit(0); // a case that never ends may still hold a thread
        return 0;
    }
}

/// <summary>Loads an assembly with what stands beside it, and shares Uphold itself, so that both sides hear the same promises.</summary>
internal sealed class Beside(string file, string? instead = null, byte[]? image = null) : AssemblyLoadContext("checked", isCollectible: false)
{
    private readonly AssemblyDependencyResolver _resolver = new(file);
    private readonly Dictionary<string, string> _packages = Packages(file);

    protected override Assembly? Load(AssemblyName name)
    {
        if (name.Name is "Uphold" or "Uphold.Testing") return Default.LoadFromAssemblyName(new AssemblyName(name.Name));
        if (image is not null && name.Name == instead) return LoadFromStream(new MemoryStream(image));
        var near = _resolver.ResolveAssemblyToPath(name) ?? Path.Combine(Path.GetDirectoryName(file)!, name.Name + ".dll");
        if (!File.Exists(near) && _packages.TryGetValue(name.Name ?? "", out var kept)) near = kept;
        return File.Exists(near) ? LoadFromAssemblyPath(near) : null;
    }

    /// <summary>A library's build leaves its NuGet packages where they are, and only names them in FILE.deps.json.</summary>
    private static Dictionary<string, string> Packages(string file)
    {
        var found = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
        var listed = Path.ChangeExtension(file, ".deps.json");
        if (!File.Exists(listed)) return found;
        var home = Environment.GetEnvironmentVariable("NUGET_PACKAGES") ?? Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.UserProfile), ".nuget", "packages");
        var root = JsonDocument.Parse(File.ReadAllText(listed)).RootElement;
        if (!root.TryGetProperty("targets", out var targets) || !root.TryGetProperty("libraries", out var libraries)) return found;
        foreach (var target in targets.EnumerateObject())
            foreach (var library in target.Value.EnumerateObject())
                if (library.Value.TryGetProperty("runtime", out var files) && libraries.TryGetProperty(library.Name, out var about) && about.TryGetProperty("path", out var path))
                    foreach (var f in files.EnumerateObject())
                        if (Path.Combine(home, path.GetString()!, f.Name) is var full && File.Exists(full)) found.TryAdd(Path.GetFileNameWithoutExtension(f.Name), full);
        return found;
    }
}
