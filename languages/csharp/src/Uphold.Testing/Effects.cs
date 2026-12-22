using System.Reflection;
using System.Reflection.Emit;
using System.Runtime.CompilerServices;

namespace Uphold.Testing;

/// <summary>
/// Finds what a method uses besides its arguments, by following its calls through compiled code. .NET has no
/// sandbox, so a method that can reach files, the network or another program isn't run at all.
/// </summary>
internal static class Effects
{
    public const Effect Unsafe = Effect.Files | Effect.Network | Effect.Processes;

    public sealed record Use(Effect Effect, string What, string Via);

    private static readonly string Framework = Path.GetDirectoryName(typeof(object).Assembly.Location)!;

    public static bool IsFramework(Assembly a) =>
        a == typeof(Promise).Assembly || a == typeof(Effects).Assembly || (!a.IsDynamic && Path.GetDirectoryName(Path.GetDirectoryName(a.Location)) is { } up
            && Path.GetDirectoryName(Path.GetDirectoryName(Framework)) is { } shared && up.StartsWith(shared, StringComparison.Ordinal));

    public static Effect Of(MethodBase m)
    {
        var type = m.DeclaringType;
        if (type is null) return Effect.None;
        var (space, name) = (type.Namespace ?? "", type.Name);
        switch (space, name)
        {
            case ("System", "DateTime" or "DateTimeOffset") when m.Name is "get_Now" or "get_UtcNow" or "get_Today":
            case ("System", "Environment") when m.Name is "get_TickCount" or "get_TickCount64":
            case ("System", "TimeProvider") when m.Name is "get_System":
            case ("System.Diagnostics", "Stopwatch") when m.Name is "GetTimestamp" or "StartNew" or "Start" or "GetElapsedTime":
                return Effect.Clock;
            case ("System", "Environment") when m.Name is not ("get_NewLine" or "get_ProcessorCount" or "get_CurrentManagedThreadId" or "get_HasShutdownStarted" or "get_StackTrace" or "get_Version"):
            case ("System", "Console") when m.Name.StartsWith("Read", StringComparison.Ordinal) || m.Name is "get_In" or "OpenStandardInput":
                return Effect.Environment;
            case ("System", "Random") when m.Name is "get_Shared" || (m.IsConstructor && m.GetParameters().Length == 0):
            case ("System", "Guid") when m.Name is "NewGuid" or "CreateVersion7":
            case ("System.Security.Cryptography", "RandomNumberGenerator") when m.Name is not "Dispose":
                return Effect.Chance;
            case ("System.IO", "File" or "Directory" or "FileInfo" or "DirectoryInfo" or "FileStream" or "DriveInfo" or "FileSystemWatcher" or "RandomAccess"):
            case ("System.IO", "Path") when m.Name is "GetTempFileName":
            case ("System.IO", "StreamReader" or "StreamWriter") when m.IsConstructor && m.GetParameters() is [{ ParameterType: var first }, ..] && first == typeof(string):
            case ("System.Xml", "XmlReader" or "XmlWriter") when m.Name is "Create" && m.GetParameters()[0].ParameterType == typeof(string):
                return Effect.Files;
            case ("System.Diagnostics", "Process" or "ProcessStartInfo"):
                return Effect.Processes;
            case ("Microsoft.Win32", "Registry" or "RegistryKey"):
                return Effect.Environment;
        }
        return space.StartsWith("System.Net", StringComparison.Ordinal) && name is not ("WebUtility" or "IPAddress" or "HttpStatusCode" or "IPNetwork" or "IPEndPoint" or "HttpMethod" or "MediaTypeHeaderValue" or "HttpRequestMessage" or "HttpResponseMessage")
            && !space.StartsWith("System.Net.Http.Headers", StringComparison.Ordinal) && !space.StartsWith("System.Net.Mime", StringComparison.Ordinal) ? Effect.Network : Effect.None;
    }

    /// <summary>Everything a method can reach. A call through an interface counts for the types that the code makes, or that a case hands in.</summary>
    public static List<Use> Reached(MethodBase start, IEnumerable<Type> handedIn)
    {
        var found = new Dictionary<Effect, Use>();
        var seen = new HashSet<MethodBase>();
        var alive = new HashSet<Type>();
        var asked = new HashSet<MethodInfo>();
        var work = new Queue<(MethodBase Method, string Via)>();

        void Go(MethodBase m, string via) { if (seen.Count < 20_000 && seen.Add(m)) work.Enqueue((m, via)); }
        void Answer(MethodInfo asked, Type type)
        {
            if (asked.DeclaringType is not { } owner || !owner.IsAssignableFrom(type) || type.IsInterface) return;
            try
            {
                if (owner.IsInterface)
                {
                    var map = type.GetInterfaceMap(owner);
                    for (var i = 0; i < map.InterfaceMethods.Length; i++)
                        if (map.InterfaceMethods[i].MetadataToken == asked.MetadataToken) Go(map.TargetMethods[i], Name(asked));
                }
                else if (type.GetMethods(BindingFlags.Instance | BindingFlags.Public | BindingFlags.NonPublic).FirstOrDefault(m => m.GetBaseDefinition().MetadataToken == asked.GetBaseDefinition().MetadataToken && m.Name == asked.Name) is { } real)
                    Go(real, Name(asked));
            }
            catch (Exception e) when (e is ArgumentException or NotSupportedException or InvalidOperationException) { }
        }
        void Live(Type? type)
        {
            if (type is null || type.ContainsGenericParameters || IsFramework(type.Assembly) || !alive.Add(type)) return;
            if (type.TypeInitializer is { } first) Go(first, type.Name);
            foreach (var m in asked.ToArray()) Answer(m, type);
        }

        foreach (var type in handedIn) Live(type);
        Go(Code.Body(start), Name(start));
        while (work.TryDequeue(out var next))
        {
            var (method, _) = next;
            foreach (var step in Code.Steps(method))
            {
                if (step.Operand is FieldInfo { IsStatic: true, DeclaringType: { } holder } && !IsFramework(holder.Assembly) && !holder.ContainsGenericParameters && holder.TypeInitializer is { } init) Go(init, holder.Name);
                if (step.Operand is not MethodBase called || called.DeclaringType is null) continue;
                var effect = Of(called);
                if (effect != Effect.None) found.TryAdd(effect, new(effect, Name(called), Name(method)));
                if (IsFramework(called.DeclaringType.Assembly)) continue;
                if (step.Op == OpCodes.Newobj) Live(called.DeclaringType);
                if (called.IsStatic && called.DeclaringType is { ContainsGenericParameters: false, TypeInitializer: { } fresh }) Go(fresh, called.DeclaringType.Name);
                Go(Code.Body(called), Name(called));
                if (called is MethodInfo { IsVirtual: true } v && asked.Add(v))
                    foreach (var type in alive.ToArray()) Answer(v, type);
            }
        }
        return [.. found.Values];
    }

    public static string Name(MethodBase m)
    {
        var type = m.DeclaringType;
        while (type is { IsNested: true, DeclaringType: { } outer } && type.IsDefined(typeof(CompilerGeneratedAttribute))) type = outer;
        var name = m.IsConstructor ? "new" : m.Name.StartsWith("get_", StringComparison.Ordinal) || m.Name.StartsWith("set_", StringComparison.Ordinal) ? m.Name[4..] : m.Name;
        if (name.StartsWith('<') && name.IndexOf('>') is > 1 and var end) name = name[1..end];
        return m.IsConstructor ? $"new {Show.Name(type!)}" : $"{Show.Name(type!)}.{name}";
    }
}
