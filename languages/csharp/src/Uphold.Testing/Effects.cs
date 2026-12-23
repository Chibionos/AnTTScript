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
            case ("System.IO", "Directory") when m.Name is "GetCurrentDirectory":
                return Effect.Environment;
            case ("System.IO", "FileInfo" or "DirectoryInfo") when m.IsConstructor || m.Name is "get_Name" or "get_FullName" or "get_Extension" or "get_DirectoryName" or "ToString":
            case ("System.IO", "FileStream") when !m.IsConstructor: // whoever opened it is counted
                return Effect.None;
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
        return space.StartsWith("System.Net", StringComparison.Ordinal) && !Harmless(type, space, name) ? Effect.Network : Effect.None;
    }

    /// <summary>What only holds a value, and what is judged by <see cref="Sends"/> and <see cref="Wires"/>.</summary>
    private static bool Harmless(Type type, string space, string name) =>
        type.IsEnum || space.StartsWith("System.Net.Http.Headers", StringComparison.Ordinal) || space.StartsWith("System.Net.Mime", StringComparison.Ordinal)
        || name.EndsWith("Exception", StringComparison.Ordinal) || name.EndsWith("Content", StringComparison.Ordinal) || name.EndsWith("EndPoint", StringComparison.Ordinal)
        || name is "WebUtility" or "IPAddress" or "IPNetwork" or "HttpMethod" or "HttpVersion" or "HttpRequestMessage" or "HttpResponseMessage" or "HttpRequestOptions" or "HttpRequestOptionsKey`1"
            or "HttpClient" or "HttpMessageInvoker" or "HttpMessageHandler" or "DelegatingHandler" or "HttpClientHandler" or "SocketsHttpHandler" or "HttpClientJsonExtensions"
            or "Cookie" or "CookieCollection" or "CookieContainer" or "NetworkCredential" or "CredentialCache" or "WebHeaderCollection" or "WebProxy" or "IWebProxy" or "ICredentials";

    /// <summary>Hands a request to an HTTP client, which only reaches the network when the client has a real connection under it.</summary>
    private static bool Sends(MethodBase m) => m.DeclaringType is { Namespace: "System.Net.Http" or "System.Net.Http.Json", Name: "HttpClient" or "HttpMessageInvoker" or "HttpClientJsonExtensions" }
        && new[] { "Send", "Get", "Post", "Put", "Patch", "Delete" }.Any(w => m.Name.StartsWith(w, StringComparison.Ordinal));

    /// <summary>Makes such a connection.</summary>
    private static bool Wires(MethodBase m) => m.IsConstructor && m.DeclaringType is { Namespace: "System.Net.Http" } t && (t.Name is "HttpClientHandler" or "SocketsHttpHandler" || t.Name == "HttpClient" && m.GetParameters().Length == 0);

    private static bool Clients(Type t) => t.Namespace == "System.Net.Http" && t.Name is "HttpClient" or "HttpMessageInvoker" or "HttpMessageHandler" or "HttpClientHandler" or "SocketsHttpHandler" or "IHttpClientFactory";

    /// <summary>Keeps a function for later, or only holds it, so that handing one over doesn't run it.</summary>
    private static bool OnlyHolds(MethodBase m) => m.DeclaringType is { } t && (t.Namespace?.StartsWith("System.Collections", StringComparison.Ordinal) == true && !m.IsStatic && (m.IsConstructor || m.Name is "Add" or "set_Item" or "TryAdd" or "Enqueue" or "Push" or "Insert")
        || t.Namespace == "System" && t.Name.Split('`')[0] is "Lazy" or "Tuple" or "ValueTuple" or "Delegate" or "MulticastDelegate" || t.Namespace == "System.Threading" && t.Name is "Interlocked" or "Volatile");

    /// <summary>Whether running a function of the one type can run one of the other.</summary>
    private static bool Same(Type held, Type run)
    {
        if (run == typeof(Delegate) || run == typeof(MulticastDelegate) || held == run) return true;
        if (held.ContainsGenericParameters || run.ContainsGenericParameters) return held.IsGenericType && run.IsGenericType && held.GetGenericTypeDefinition() == run.GetGenericTypeDefinition();
        return run.IsAssignableFrom(held);
    }

    /// <summary>
    /// Everything a method can reach. A call through an interface counts for the types that the code makes, or that a
    /// case hands in. A function that is only stored, as in a Lazy, counts once something runs a function of its type.
    /// </summary>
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

        var held = new List<(Type Kind, MethodBase Method, string Via)>();
        var run = new HashSet<Type>();
        Use? sent = null;
        var wired = start.GetParameters().Any(p => Clients(p.ParameterType)) || handedIn.Any(Clients);

        void Run(Type kind)
        {
            if (!run.Add(kind)) return;
            foreach (var h in held.ToArray()) if (Same(h.Kind, kind)) Call(h.Method, h.Via, false);
        }
        void Call(MethodBase called, string via, bool made)
        {
            if (called.DeclaringType is not { } owner) return;
            var effect = Of(called);
            if (effect != Effect.None) found.TryAdd(effect, new(effect, Name(called), via));
            if (Wires(called)) wired = true;
            if (Sends(called)) sent ??= new(Effect.Network, Name(called), via);
            if (typeof(Delegate).IsAssignableFrom(owner) && !called.IsConstructor && called.Name.Contains("Invoke", StringComparison.Ordinal)) Run(owner);
            if (IsFramework(owner.Assembly))
            {
                if (owner is { Name: "Lazy`1", Namespace: "System" } && called.Name == "get_Value") Run(typeof(Func<>).MakeGenericType(owner.GetGenericArguments()));
                else if (!OnlyHolds(called) && !typeof(Delegate).IsAssignableFrom(owner))
                    foreach (var p in called.GetParameters())
                        if (typeof(Delegate).IsAssignableFrom(p.ParameterType)) Run(p.ParameterType);
                return;
            }
            if (made) Live(owner);
            if (called.IsStatic && owner is { ContainsGenericParameters: false, TypeInitializer: { } fresh }) Go(fresh, owner.Name);
            Go(Code.Body(called), Name(called));
            if (called is MethodInfo { IsVirtual: true } v && asked.Add(v))
                foreach (var type in alive.ToArray()) Answer(v, type);
        }

        foreach (var type in handedIn) Live(type);
        Go(Code.Body(start), Name(start));
        while (work.TryDequeue(out var next))
        {
            var steps = Code.Steps(next.Method);
            var via = Name(next.Method);
            for (var i = 0; i < steps.Length; i++)
            {
                var step = steps[i];
                if (step.Operand is FieldInfo { IsStatic: true, DeclaringType: { } holder } && !IsFramework(holder.Assembly) && !holder.ContainsGenericParameters && holder.TypeInitializer is { } init) Go(init, holder.Name);
                if (step.Operand is not MethodBase called) continue;
                if ((step.Op == OpCodes.Ldftn || step.Op == OpCodes.Ldvirtftn) && i + 1 < steps.Length && steps[i + 1].Op == OpCodes.Newobj && steps[i + 1].Operand is ConstructorInfo { DeclaringType: { } kind } && typeof(Delegate).IsAssignableFrom(kind))
                {
                    held.Add((kind, called, via));
                    if (run.Any(r => Same(kind, r))) Call(called, via, false);
                }
                else Call(called, via, step.Op == OpCodes.Newobj);
            }
        }
        if (sent is not null && wired) found.TryAdd(Effect.Network, sent);
        return [.. found.Values];
    }

    private static readonly System.Collections.Concurrent.ConcurrentDictionary<MethodBase, bool> Hurting = new();

    /// <summary>Whether making a value this way could touch files, the network or another program.</summary>
    public static bool Hurts(MethodBase maker) => Hurting.GetOrAdd(maker, m => (Of(m) & Unsafe) != 0 || Wires(m) || !IsFramework(m.DeclaringType!.Assembly) && Reached(m, []).Any(u => (u.Effect & Unsafe) != 0));

    public static string Name(MethodBase m)
    {
        var type = m.DeclaringType;
        while (type is { IsNested: true, DeclaringType: { } outer } && type.IsDefined(typeof(CompilerGeneratedAttribute))) type = outer;
        var name = m.IsConstructor ? "new" : m.IsSpecialName && (m.Name.StartsWith("get_", StringComparison.Ordinal) || m.Name.StartsWith("set_", StringComparison.Ordinal)) ? m.Name[4..] : m.Name;
        if (name.StartsWith('<') && name.IndexOf('>') is > 1 and var end) name = name[1..end];
        return m.IsConstructor ? $"new {Show.Name(type!)}" : $"{Show.Name(type!)}.{name}";
    }
}
