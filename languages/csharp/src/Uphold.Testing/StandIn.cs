using System.Linq.Expressions;
using System.Reflection;
using System.Runtime.CompilerServices;

namespace Uphold.Testing;

/// <summary>What a function or interface argument answers, and the log of the calls it got.</summary>
internal sealed class StandIn(Made? answer, bool fails)
{
    private static readonly ConditionalWeakTable<Delegate, StandIn> All = [];
    private static readonly MethodInfo Asked = typeof(StandIn).GetMethod(nameof(Called), BindingFlags.Instance | BindingFlags.NonPublic)!;

    /// <summary>The case that is running on this flow of control.</summary>
    internal sealed class Stage
    {
        public List<Call> Log { get; } = [];
        public Queue<(TaskCompletionSource<object?> Task, Func<object?> Answer, CancellationToken? Given)> Waiting { get; } = new();
        public CancellationTokenSource Source { get; } = new();
    }

    private static readonly AsyncLocal<Stage?> Now = new();
    public static Stage Start() => Now.Value = new();
    public static CancellationToken Token => Now.Value?.Source.Token ?? default;

    public string Name { get; set; } = "call";
    public static StandIn? Behind(Delegate d) => All.TryGetValue(d, out var who) ? who : null;
    public override string ToString() => fails ? "a function that fails" : $"a function returning {answer!.Text}";

    /// <summary>What an answer of this type comes down to, and whether it comes later.</summary>
    public static (Type Answer, bool Waits) Answer(Type t) =>
        t == typeof(Task) || t == typeof(ValueTask) ? (typeof(void), true)
        : t.IsGenericType && (t.GetGenericTypeDefinition() == typeof(Task<>) || t.GetGenericTypeDefinition() == typeof(ValueTask<>)) ? (t.GetGenericArguments()[0], true) : (t, false);

    public static Delegate Make(Type type, StandIn who)
    {
        var invoke = type.GetMethod("Invoke")!;
        var ps = invoke.GetParameters().Select(p => Expression.Parameter(p.ParameterType, p.Name)).ToArray();
        var call = Expression.Call(Expression.Constant(who), Asked, Expression.Constant(null, typeof(string)), Expression.Constant(invoke.ReturnType), Expression.NewArrayInit(typeof(object), ps.Select(p => Expression.Convert(p, typeof(object)))));
        var made = Expression.Lambda(type, invoke.ReturnType == typeof(void) ? call : Expression.Convert(call, invoke.ReturnType), ps).Compile();
        All.Add(made, who);
        return made;
    }

    private object? Called(string? method, Type returns, object?[] args)
    {
        var stage = Now.Value;
        stage?.Log.Add(new(method ?? Name, args));
        object? Give() => fails ? throw new FailedCall(method ?? Name) : answer?.Make();
        var (type, waits) = Answer(returns);
        if (!waits || stage is null) return waits ? Finished(returns, Give()) : Give();
        var later = new TaskCompletionSource<object?>();
        stage.Waiting.Enqueue((later, Give, args.OfType<CancellationToken>().Cast<CancellationToken?>().FirstOrDefault()));
        return Wrap(returns, type, later.Task);
    }

    public static object Finished(Type returns, object? value) => Wrap(returns, Answer(returns).Answer, Task.FromResult(value));

    private static object Wrap(Type returns, Type type, Task<object?> task) =>
        returns == typeof(Task) ? task : returns == typeof(ValueTask) ? new ValueTask(task)
        : typeof(StandIn).GetMethod(returns.GetGenericTypeDefinition() == typeof(Task<>) ? nameof(AsTask) : nameof(AsValueTask), BindingFlags.Static | BindingFlags.NonPublic)!.MakeGenericMethod(type).Invoke(null, [task])!;

    private static async Task<T> AsTask<T>(Task<object?> task) => (T)(await task)!;
    private static ValueTask<T> AsValueTask<T>(Task<object?> task) => new(AsTask<T>(task));

    public static object Proxy(Type type) => typeof(DispatchProxy).GetMethods().First(m => m.Name == nameof(DispatchProxy.Create) && m.IsGenericMethod).MakeGenericMethod(type, typeof(StandInFor)).Invoke(null, null)!;

    /// <summary>An object behind an interface that nothing beside it implements.</summary>
    internal class StandInFor : DispatchProxy
    {
        protected override object? Invoke(MethodInfo? method, object?[]? args)
        {
            var (type, _) = Answer(method!.ReturnType);
            var pool = type == typeof(void) ? [Made.Of(null)] : new Pool(Hints.None, method.DeclaringType!.Assembly, _ => true).Of(type);
            return new StandIn(pool.Count > 1 && type != typeof(bool) ? pool[1] : pool[0], false).Called(method.Name, method.ReturnType, args ?? []);
        }
    }
}
