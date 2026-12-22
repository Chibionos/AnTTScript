using System.Diagnostics;
using System.Reflection;
using System.Reflection.Metadata;
using System.Reflection.Metadata.Ecma335;
using System.Reflection.PortableExecutable;

namespace Uphold.Testing;

/// <summary>Finds the file and line of a method in the debug information beside its assembly.</summary>
internal static class Sources
{
    private static readonly Dictionary<Assembly, MetadataReader?> Known = [];

    public static MetadataReader? Reader(Assembly a)
    {
        lock (Known)
        {
            if (Known.TryGetValue(a, out var had)) return had;
            MetadataReader? reader = null;
            if (File.Exists(a.Location))
            {
                var pe = new PEReader(File.OpenRead(a.Location));
                if (pe.TryOpenAssociatedPortablePdb(a.Location, p => File.Exists(p) ? File.OpenRead(p) : null, out var pdb, out _)) reader = pdb!.GetMetadataReader();
            }
            return Known[a] = reader;
        }
    }

    public static (string, int) Of(MethodBase? method, Type? type)
    {
        var from = method is not null ? [Code.Body(method)] : type!.GetConstructors(BindingFlags.Instance | BindingFlags.Public | BindingFlags.NonPublic).Cast<MethodBase>().Concat(type.GetMethods(BindingFlags.Instance | BindingFlags.Public | BindingFlags.NonPublic | BindingFlags.DeclaredOnly)).ToArray();
        foreach (var m in from)
        {
            if (Reader(m.Module.Assembly) is not { } reader) return ("", 0);
            var handle = MetadataTokens.MethodDefinitionHandle(m.MetadataToken & 0xFFFFFF);
            if (handle.IsNil || MetadataTokens.GetRowNumber(handle) > reader.MethodDebugInformation.Count) continue;
            foreach (var p in reader.GetMethodDebugInformation(handle).GetSequencePoints())
                if (!p.IsHidden) return (reader.GetString(reader.GetDocument(p.Document).Name), p.StartLine);
        }
        return ("", 0);
    }
}
