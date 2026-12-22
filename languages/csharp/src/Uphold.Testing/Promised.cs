using System.Diagnostics;
using System.Reflection;

namespace Uphold.Testing;

/// <summary>A promise that a case broke, or that couldn't be tried.</summary>
public sealed class NotKeptException(string report) : Exception(report);

/// <summary>
/// The promises of one method, law or type, as one test. In xunit:
/// <code>
/// public static IEnumerable&lt;object[]&gt; All => Promised.In(typeof(Bill)).Select(p => new object[] { p });
///
/// [Theory, MemberData(nameof(All))]
/// public void Kept(Promised promised) => promised.Holds();
/// </code>
/// </summary>
public sealed class Promised
{
    private readonly Target? _target;
    private readonly Checker.Keepers? _keepers;
    private readonly string _name;

    private Promised(Target target, Checker.Keepers keepers) => (_target, _keepers, _name) = (target, keepers, target.Name);
    private Promised(string why) => _name = why;

    /// <summary>All the promises in the assembly that holds a type.</summary>
    public static IEnumerable<Promised> In(Type anyTypeInIt) => In(anyTypeInIt.Assembly);

    /// <summary>All the promises in an assembly.</summary>
    public static IEnumerable<Promised> In(Assembly assembly)
    {
        if (Gone(assembly) is { } why) return [new(why)];
        var targets = Checker.Targets(assembly);
        var keepers = new Checker.Keepers(targets);
        return targets.Select(t => new Promised(t, keepers));
    }

    /// <summary>Why the promises in method bodies aren't there to be checked, if so.</summary>
    internal static string? Gone(Assembly assembly) =>
        assembly.GetCustomAttribute<DebuggableAttribute>() is not { IsJITOptimizerDisabled: true } && assembly.GetReferencedAssemblies().Any(a => a.Name == "Uphold") && !assembly.IsDefined(typeof(AssemblyMetadataAttribute)) | !assembly.GetCustomAttributes<AssemblyMetadataAttribute>().Any(a => a is { Key: "Uphold", Value: "on" })
            ? $"{assembly.GetName().Name} is a Release build, which has no promises in it. Check a Debug build" : null;

    /// <summary>Tries to break them.</summary>
    public Found Check(Settings? settings = null) =>
        _target is null ? new Found { Name = "promises", Kind = "assembly", Why = _name } : Checker.Check(_target, _keepers!, settings ?? new());

    /// <summary>Throws when a case breaks a promise, and when nothing could be tried. Pass <paramref name="skip"/> to skip the test instead, as with Assert.Skip.</summary>
    public void Holds(Action<string>? skip = null, Settings? settings = null)
    {
        var found = Check(settings);
        if (found.Status == Status.Kept) return;
        if (found.Status == Status.NotChecked && skip is not null) { skip($"not checked: {found.Why}"); return; }
        throw new NotKeptException(Report.Text([found]));
    }

    /// <summary>The name, for the list of tests.</summary>
    public override string ToString() => _name;
}
