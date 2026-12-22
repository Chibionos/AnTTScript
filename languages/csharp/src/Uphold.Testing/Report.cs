using System.Text;

namespace Uphold.Testing;

/// <summary>One report, as text for people and as SARIF for GitHub and other tools.</summary>
public static class Report
{
    /// <summary>The report as text.</summary>
    public static string Text(IReadOnlyList<Found> found, bool quiet = false)
    {
        var text = new StringBuilder();
        foreach (var f in found)
        {
            var where = f.File.Length > 0 ? $"  ({Short(f.File)}:{f.Line})" : "";
            switch (f.Status)
            {
                case Status.Broken:
                    text.AppendLine($"BROKEN       {f.Name}{where}");
                    foreach (var b in f.Broken)
                    {
                        text.AppendLine($"  \"{b.Promise}\": {b.Message}");
                        if (b.Given.Length > 0) text.AppendLine($"    given {b.Given}");
                        foreach (var also in b.Also) text.AppendLine($"    also {also}");
                        if (b.Times > 3) text.AppendLine($"    and {b.Times - 3:N0} more of the {f.Cases:N0} cases tried");
                        if (b.At is { } at) text.AppendLine($"    at {Short(at.File)}:{at.Line}");
                    }
                    break;
                case Status.NotChecked: text.AppendLine($"NOT CHECKED  {f.Name}{where}").AppendLine($"  {f.Why}"); break;
                case Status.Kept when !quiet:
                    text.AppendLine($"checked  {f.Name}, {f.Cases:N0} case{(f.Cases == 1 ? "" : "s")}, {(f.Every ? "every small one" : "a sample")}");
                    if (f.Why.Length > 0) text.AppendLine($"  {f.Why}");
                    break;
            }
            if (f.Status != Status.Kept || !quiet) foreach (var a in f.Assumed) text.AppendLine($"  taken as true: {a}");
        }
        int Count(Status s) => found.Count(f => f.Status == s);
        return text.Append($"\n{Count(Status.Kept)} kept, {Count(Status.Broken)} broken, {Count(Status.NotChecked)} not checked").ToString();
    }

    /// <summary>0 when all was kept, 1 when something broke, 2 when something couldn't be checked.</summary>
    public static int ExitCode(IReadOnlyList<Found> found) =>
        found.Any(f => f.Status == Status.Broken) ? 1 : found.Count == 0 || found.Any(f => f.Status == Status.NotChecked) ? 2 : 0;

    private static string Short(string path) => Path.GetRelativePath(Environment.CurrentDirectory, path) is var near && !near.StartsWith("../..", StringComparison.Ordinal) ? near : path;

    /// <summary>SARIF 2.1.0. Each result says what it rests on in <c>properties.basis</c>.</summary>
    public static object Sarif(IReadOnlyList<Found> found)
    {
        static Dictionary<string, object?> Result(Found f, string rule, string kind, string level, string message, string basis, Broken? b = null)
        {
            var (file, line) = b?.At ?? (f.File, f.Line);
            var properties = new Dictionary<string, object?> { ["basis"] = basis, ["line"] = f.Line, ["cases"] = f.Cases, ["every"] = f.Every, ["assumed"] = f.Assumed, ["kind"] = f.Kind };
            if (b is not null) (properties["given"], properties["also"], properties["times"]) = (b.Given, b.Also, b.Times);
            return new()
            {
                ["ruleId"] = rule, ["kind"] = kind, ["level"] = level, ["message"] = new { text = message }, ["properties"] = properties,
                ["locations"] = new[] { new { physicalLocation = new { artifactLocation = new { uri = Short(file).Replace('\\', '/') }, region = new { startLine = Math.Max(1, line) } }, logicalLocations = new[] { new { fullyQualifiedName = f.Name } } } },
            };
        }
        var results = found.SelectMany(f => f.Status switch
        {
            Status.Kept => [Result(f, "kept", "pass", "none", $"{f.Name} keeps its promises", "checked")],
            Status.NotChecked => [Result(f, "not checked", "notApplicable", "none", $"{f.Name} wasn't checked: {f.Why}", "not checked")],
            _ => f.Broken.Select(b => Result(f, b.Promise, "fail", "error", $"{f.Name} breaks \"{b.Promise}\": {b.Message}. Given {b.Given}", "a case that breaks it", b)),
        }).ToList();
        return new Dictionary<string, object?>
        {
            ["$schema"] = "https://json.schemastore.org/sarif-2.1.0.json",
            ["version"] = "2.1.0",
            ["runs"] = new[] { new { tool = new { driver = new { name = "uphold", rules = results.Select(r => (string)r["ruleId"]!).Distinct().Order(StringComparer.Ordinal).Select(id => new { id }) } }, results } },
        };
    }
}
