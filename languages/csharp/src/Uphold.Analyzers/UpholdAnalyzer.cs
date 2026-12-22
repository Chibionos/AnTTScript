using System.Collections.Immutable;
using Microsoft.CodeAnalysis;
using Microsoft.CodeAnalysis.CSharp;
using Microsoft.CodeAnalysis.CSharp.Syntax;
using Microsoft.CodeAnalysis.Diagnostics;
using Microsoft.CodeAnalysis.Operations;

namespace Uphold.Analyzers;

/// <summary>Judges promises during the build and in the editor.</summary>
[DiagnosticAnalyzer(LanguageNames.CSharp)]
public sealed class UpholdAnalyzer : DiagnosticAnalyzer
{
    private const string Help = "https://github.com/Chibionos/AnTTScript/tree/main/languages/csharp#in-the-build";

    private static DiagnosticDescriptor Make(string id, string title, string message, DiagnosticSeverity severity) =>
        new(id, title, message, "Promises", severity, isEnabledByDefault: true, helpLinkUri: Help);

    internal static readonly DiagnosticDescriptor
        BrokenRule = Make("UPH001", "A case breaks a promise", "{0} breaks \"{1}\": {2}, given {3}", DiagnosticSeverity.Error),
        Undeclared = Make("UPH002", "It uses something it doesn't say", "{0} uses {1} through {2}, and its Touches doesn't say so", DiagnosticSeverity.Error),
        Misplaced = Make("UPH003", "A promise in the wrong place", "{0}", DiagnosticSeverity.Warning),
        Reassigned = Make("UPH004", "A rule reads an argument that the method changes", "The method gives {0} another value, and the rule sees the last one: write Before({0}) for the value at the call", DiagnosticSeverity.Warning),
        Unwritten = Make("UPH005", "A promise is still to do", "Still to do: {0}", DiagnosticSeverity.Warning),
        Left = Make("UPH100", "Left to the tests", "The build didn't try {0}, since {1}. Its promises need a test", DiagnosticSeverity.Info);

    /// <inheritdoc/>
    public override ImmutableArray<DiagnosticDescriptor> SupportedDiagnostics { get; } = ImmutableArray.Create(BrokenRule, Undeclared, Misplaced, Reassigned, Unwritten, Left);

    /// <inheritdoc/>
    public override void Initialize(AnalysisContext context)
    {
        context.EnableConcurrentExecution();
        context.ConfigureGeneratedCodeAnalysis(GeneratedCodeAnalysisFlags.None);
        context.RegisterCompilationStartAction(start =>
        {
            var types = new Types(start.Compilation);
            if (types.Promise is null) return;
            start.RegisterOperationBlockAction(c => { if (c.OwningSymbol is IMethodSymbol m) new Method(c, m, types).Judge(); });
            if (types.Keeps is not null)
                start.RegisterSymbolAction(c =>
                {
                    var type = (INamedTypeSymbol)c.Symbol;
                    if (type.GetMembers().OfType<IPropertySymbol>().Any(p => p.GetAttributes().Any(a => SymbolEqualityComparer.Default.Equals(a.AttributeClass, types.Keeps)))) Kept.Judge(c, type, types);
                }, SymbolKind.NamedType);
        });
    }

    internal sealed class Types(Compilation compilation)
    {
        public Compilation Compilation => compilation;
        public INamedTypeSymbol? Promise { get; } = compilation.GetTypeByMetadataName("Uphold.Promise");
        public INamedTypeSymbol? Keeps { get; } = compilation.GetTypeByMetadataName("Uphold.KeepsAttribute");
        public INamedTypeSymbol? Law { get; } = compilation.GetTypeByMetadataName("Uphold.LawAttribute");
        public bool Is(IMethodSymbol m) => SymbolEqualityComparer.Default.Equals(m.ContainingType, Promise);
    }

    private const int Enough = 400;

    private sealed class Method(OperationBlockAnalysisContext context, IMethodSymbol method, Types types)
    {
        private string Name => $"{method.ContainingType.Name}.{(method.AssociatedSymbol ?? method).Name}";

        public void Judge()
        {
            var body = context.OperationBlocks.OfType<IBlockOperation>().FirstOrDefault();
            if (body is null) return;
            var all = body.Descendants().OfType<IInvocationOperation>().Where(i => types.Is(i.TargetMethod)).ToList();
            var isLaw = method.GetAttributes().Any(a => SymbolEqualityComparer.Default.Equals(a.AttributeClass, types.Law));
            var first = body.Operations.TakeWhile(o => o is IExpressionStatementOperation { Operation: IInvocationOperation i } && types.Is(i.TargetMethod)).Select(o => (IInvocationOperation)((IExpressionStatementOperation)o).Operation).ToList();
            foreach (var call in all.Where(c => c.TargetMethod.Name != "Before" && !first.Contains(c) && !AtTopOfItsOwn(c)))
                context.ReportDiagnostic(Diagnostic.Create(Misplaced, call.Syntax.GetLocation(), $"Write {call.TargetMethod.Name} before the other lines of the method, so that it's there whichever way the method goes"));
            foreach (var call in all.Where(c => c.TargetMethod.Name == "Before"))
            {
                if (!Above(call).Any(o => o is IAnonymousFunctionOperation)) context.ReportDiagnostic(Diagnostic.Create(Misplaced, call.Syntax.GetLocation(), "Before works inside the rule of an Ensures"));
                else if (call.Arguments[0].Value is not (IParameterReferenceOperation or IInstanceReferenceOperation or IConversionOperation { Operand: IParameterReferenceOperation })) context.ReportDiagnostic(Diagnostic.Create(Misplaced, call.Syntax.GetLocation(), "Before takes a parameter or this. Read what you need from what it gives back, as in Before(rows).Count"));
            }
            foreach (var call in first.Where(c => c.TargetMethod.Name == "Todo")) context.ReportDiagnostic(Diagnostic.Create(Unwritten, call.Syntax.GetLocation(), call.Arguments[0].Value.ConstantValue.Value));
            Overwritten(body, first);
            if (first.Count == 0 && !isLaw) return;
            var touches = first.Where(c => c.TargetMethod.Name == "Touches").ToList();
            if (touches.Count > 0) Touching(body, touches);
            if (first.Any(c => c.TargetMethod.Name is "Todo" or "Calls" or "Cancelled")) { Leave(first.Any(c => c.TargetMethod.Name == "Todo") ? "a promise is still to do" : "it's about calls that a stand-in has to make"); return; }
            if (!isLaw && first.All(c => c.TargetMethod.Name is "Touches")) return;
            Try(first, isLaw);
        }

        private static bool AtTopOfItsOwn(IInvocationOperation call) =>
            call.Parent is IExpressionStatementOperation { Parent: IBlockOperation { Parent: ILocalFunctionOperation } block } statement && block.Operations.TakeWhile(o => o != statement).All(o => o is IExpressionStatementOperation { Operation: IInvocationOperation });

        private static IEnumerable<IOperation> Above(IOperation op) { for (var at = op.Parent; at is not null; at = at.Parent) yield return at; }

        private void Leave(string why)
        {
            if (method.Locations.FirstOrDefault() is { } at) context.ReportDiagnostic(Diagnostic.Create(Left, at, Name, why));
        }

        private void Overwritten(IBlockOperation body, List<IInvocationOperation> first)
        {
            var written = new HashSet<ISymbol>(SymbolEqualityComparer.Default);
            foreach (var op in body.Descendants())
                if ((op switch { IAssignmentOperation a => a.Target, IIncrementOrDecrementOperation i => i.Target, IArgumentOperation { Parameter.RefKind: RefKind.Ref or RefKind.Out } g => g.Value, _ => null }) is IParameterReferenceOperation p) written.Add(p.Parameter);
            foreach (var use in first.Where(c => c.TargetMethod.Name == "Ensures").SelectMany(c => c.Descendants()).OfType<IParameterReferenceOperation>().Where(p => written.Contains(p.Parameter)))
                if (!Above(use).TakeWhile(o => o is not IAnonymousFunctionOperation).Any(o => o is IInvocationOperation { TargetMethod.Name: "Before" }))
                    context.ReportDiagnostic(Diagnostic.Create(Reassigned, use.Syntax.GetLocation(), use.Parameter.Name));
        }

        private void Touching(IBlockOperation body, List<IInvocationOperation> touches)
        {
            var said = touches.Aggregate(0, (all, t) => all | (t.Arguments[0].Value.ConstantValue.Value as int? ?? 0));
            var seen = new HashSet<IMethodSymbol>(SymbolEqualityComparer.Default);
            var told = 0;
            void Read(IOperation from, Location? at, int deep)
            {
                foreach (var op in from.Descendants())
                {
                    var used = op switch { IInvocationOperation i => i.TargetMethod, IPropertyReferenceOperation p => p.Property.GetMethod, IObjectCreationOperation c => c.Constructor, IMethodReferenceOperation r => r.Method, _ => null };
                    if (used is null) continue;
                    var here = at ?? op.Syntax.GetLocation();
                    if (Outside.Of(used) is ({ } what, var bit) && (bit & (said | told)) == 0)
                    {
                        told |= bit;
                        context.ReportDiagnostic(Diagnostic.Create(Undeclared, here, Name, what, $"{used.ContainingType.Name}.{(used.AssociatedSymbol ?? used).Name}"));
                    }
                    else if (deep < 6 && SymbolEqualityComparer.Default.Equals(used.ContainingAssembly, types.Compilation.Assembly) && !types.Is(used) && seen.Add(used))
                        foreach (var reference in used.DeclaringSyntaxReferences)
                            if (reference.GetSyntax(context.CancellationToken) is var node && types.Compilation.GetSemanticModel(node.SyntaxTree).GetOperation(node is PropertyDeclarationSyntax { ExpressionBody: { } e } ? e : node, context.CancellationToken) is { } inner) Read(inner, here, deep + 1);
                }
            }
            Read(body, null, 0);
        }

        private void Try(List<IInvocationOperation> promises, bool isLaw)
        {
            var machine = new Machine(types.Compilation, types.Promise, types.Keeps, context.CancellationToken);
            var (told, tried) = (new HashSet<string>(), 0);
            var where = method.Locations[0];
            void Tell(string rule, string message, SyntaxNode? at, string given)
            {
                if (!told.Add(rule)) return;
                var here = at is not null && at.SyntaxTree == where.SourceTree ? at.GetLocation() : where;
                context.ReportDiagnostic(Diagnostic.Create(BrokenRule, here, Name, rule, message, given));
            }
            try
            {
                if (method.IsAsync || method.ReturnType.Name is "Task" or "ValueTask" or "IAsyncEnumerable") throw new Cant("it's async");
                var (numbers, words) = Pool.Read(machine.Near([method]));
                var pool = new Pool(machine, numbers, words);
                var hasThis = !method.IsStatic;
                if (method.Parameters.Any(p => p.GetAttributes().Any(a => a.AttributeClass?.Name is "GivenAttribute" or "GivenFromAttribute"))) throw new Cant("it lists its own cases");
                var pools = method.Parameters.Select(p => pool.Of(p.Type, countReads: !isLaw)).ToList();
                if (hasThis) pools.Insert(0, pool.Of(method.ContainingType));
                foreach (var row in Pool.Grid(pools).Take(Enough * 5))
                {
                    if (tried >= Enough || machine.Steps > 300_000) break;
                    if (Case(machine, promises, isLaw, row, hasThis, Tell)) tried++;
                    if (told.Count > 0 && tried > 60) break;
                }
                if (tried == 0) Leave("no small case is allowed by what it requires");
            }
            catch (Cant why) { if (told.Count == 0) Leave(tried > 0 ? $"{why.Message}, after {tried} cases that held" : why.Message); }
        }

        private bool Case(Machine machine, List<IInvocationOperation> promises, bool isLaw, Made[] row, bool hasThis, Action<string, string, SyntaxNode?, string> tell)
        {
            var values = row.Select(m => m.Make()).ToArray();
            var self = hasThis ? values[0] : null;
            var args = hasThis ? values.Skip(1).ToArray() : values;
            var rules = new List<(string Name, SyntaxNode At, Func<object?, object?> Ask)>();
            List<(INamedTypeSymbol Kind, bool When)>? throws = null;
            var changes = new HashSet<string>();
            var given = $"{(hasThis ? row[0].Text + "." : "")}{(method.AssociatedSymbol ?? method).Name}{(method.AssociatedSymbol is IPropertySymbol { IsIndexer: false } ? "" : $"({string.Join(", ", row.Skip(hasThis ? 1 : 0).Select(m => m.Text))})")}";
            void Unread() { foreach (var a in args) if (a is IOnce o) o.Reads = 0; }

            var left = promises.Count;
            machine.OnPromise = (call, eval) =>
            {
                if (left == 0 || !promises.Any(p => p.Syntax == call.Syntax)) return false;
                left--;
                var name = call.Arguments.FirstOrDefault(a => a.Parameter?.Name == "name")?.Value.ConstantValue.Value as string;
                var rule = call.Arguments.FirstOrDefault(a => a.Parameter?.Name == "rule")?.Value;
                switch (call.TargetMethod.Name)
                {
                    case "Requires" or "Assume": if (eval(rule!) is not true) throw new NotThisCase(); break;
                    case "Ensures": rules.Add((name ?? rule!.Syntax.ToString(), call.Syntax, machine.Rule(rule!, eval))); break;
                    case "Total": throws ??= []; break;
                    case "Throws": (throws ??= []).Add(((INamedTypeSymbol)call.TargetMethod.TypeArguments[0], call.Arguments.First(a => a.Parameter?.Name == "when").Value is var when && eval(when) is true)); break;
                    case "Changes": changes.Add(call.Arguments[0].Value.Syntax.ToString()); break;
                }
                Unread();
                return true;
            };
            object? result;
            try
            {
                machine.OnBefore = null;
                result = machine.Run(method, self, args);
                machine.OnPromise = null;
                if (args.Select((a, i) => (a, i)).FirstOrDefault(p => p.a is IOnce { Reads: > 1 }) is { a: IOnce once, i: var at1 }) { tell("reads it once", $"it reads {method.Parameters[at1].Name} {once.Reads} times, and a query would run again each time", null, given); return true; }
            }
            catch (NotThisCase) { return false; }
            catch (RuleBroken e) { tell(e.Rule, e.Message, e.At, given); return true; }
            catch (Thrown e)
            {
                var listed = throws?.Where(t => e.Value is Exception real ? !machine.IsWritten(t.Kind) && machine.Map(t.Kind).IsInstanceOfType(real) : Is(e.Type, t.Kind)).ToList();
                if (isLaw) tell("law", $"it throws {e.Words}", e.At, given);
                else if (listed is null) { if (!e.Chosen) tell("doesn't crash", $"it throws {e.Words}", e.At, given); }
                else if (listed.Count == 0) tell(throws!.Count == 0 ? "total" : "throws", $"it throws {e.Words}{(throws.Count == 0 ? "" : ", which it doesn't list")}", e.At, given);
                else if (!listed.Any(t => t.When)) tell("throws", $"it throws {e.Words}, and nothing it lists allows that here", e.At, given);
                return true;
            }
            finally { machine.OnPromise = null; }
            if (isLaw) { if (result is not true) tell("law", "it is false for this case", null, given); return true; }
            var empty = method.ReturnsVoid;
            string Came() => empty || changes.Count > 0 ? $"{(empty ? "" : $"it returned {Show.Value(result)}, and ")}{(empty ? "it " : "")}left {string.Join(", ", args.Select((a, i) => (a, method.Parameters[i].Name)).Where(p => empty || changes.Contains(p.Name)).Select(p => $"{p.Name} as {Show.Value(p.a)}"))}" : $"it returned {Show.Value(result)}";
            string[] names = [.. hasThis ? ["this"] : Array.Empty<string>(), .. method.Parameters.Select(p => p.Name)];
            machine.OnBefore = name => Array.IndexOf(names, name) is >= 0 and var i ? row[i].Make() : throw new Cant($"Before({name}) isn't an argument");
            foreach (var (name, at, ask) in rules)
                try { if (ask(result) is not true) tell(name, Came(), at, given); }
                catch (Thrown e) { tell(name, $"{Came()}, and the rule itself throws {e.Words}", at, given); }
            if (machine.Broken(result) is { } rule1) tell(rule1, $"the result breaks what every {(result as Thing)?.Type.Name ?? "one of them"} keeps: {Show.Value(result)}", null, given);
            foreach (var v in values) if (machine.Broken(v) is { } rule2) tell(rule2, $"it left {Show.Value(v)}", null, given);
            if (!empty)
                for (var i = 0; i < args.Length; i++)
                    if (args[i] is not (null or string or ValueType or Delegate or IOnce) && !changes.Contains(method.Parameters[i].Name) && Show.Value(args[i]) is var now && now != Show.Value(row[i + (hasThis ? 1 : 0)].Make()))
                        tell("changes", $"it changed {method.Parameters[i].Name}, which its caller still holds, to {now}", null, given);
            return true;
        }

        private static bool Is(ITypeSymbol? type, ITypeSymbol wanted) { for (; type is not null; type = type.BaseType) if (SymbolEqualityComparer.Default.Equals(type, wanted)) return true; return false; }
    }

    /// <summary>Tries short runs of a type's public methods against what every value of it keeps.</summary>
    private static class Kept
    {
        public static void Judge(SymbolAnalysisContext context, INamedTypeSymbol type, Types types)
        {
            var machine = new Machine(types.Compilation, types.Promise, types.Keeps, context.CancellationToken);
            try
            {
                if (type.IsAbstract || type.TypeArguments.Length > 0) return;
                var code = type.DeclaringSyntaxReferences.Select(r => r.GetSyntax(context.CancellationToken)).ToList();
                var (numbers, words) = Pool.Read(code);
                var starts = new Pool(machine, numbers, words).Of(type).Take(10).ToList();
                var steps = new List<(IMethodSymbol Method, List<List<Made>> Pools)>();
                foreach (var m in type.GetMembers().OfType<IMethodSymbol>().Where(m => m is { DeclaredAccessibility: Accessibility.Public, IsStatic: false, IsImplicitlyDeclared: false, MethodKind: MethodKind.Ordinary, IsOverride: false }))
                    try { steps.Add((m, m.Parameters.Select(p => new Pool(machine, numbers, words).Of(p.Type).Take(4).ToList()).ToList())); } catch (Cant) { }
                var seen = new HashSet<string>();
                var queue = new Queue<(Made Made, int Deep)>(starts.Select(s => (s, 0)));
                for (var tried = 0; queue.Count > 0 && tried < Enough && machine.Steps < 300_000; tried++)
                {
                    var (made, deep) = queue.Dequeue();
                    var value = made.Make();
                    if (machine.Broken(value) is { } rule)
                    {
                        var at = type.GetMembers(rule).FirstOrDefault()?.Locations[0] ?? type.Locations[0];
                        context.ReportDiagnostic(Diagnostic.Create(BrokenRule, at, type.Name, rule, $"it is now {Show.Value(value)}", made.Text));
                        return;
                    }
                    if (deep == 3) continue;
                    foreach (var (method, pools) in steps)
                        foreach (var row in Pool.Grid(pools).Take(4))
                        {
                            var then = new Made(() =>
                            {
                                var on = made.Make();
                                object? back = null;
                                try { back = machine.Run(method, on, row.Select(m => m.Make()).ToArray()); } catch (Thrown) { }
                                return back is Thing t && SymbolEqualityComparer.Default.Equals(t.Type, type) ? t : on;
                            }, $"{made.Text}.{method.Name}({string.Join(", ", row.Select(m => m.Text))})");
                            try { if (seen.Add(Show.Value(then.Make()))) queue.Enqueue((then, deep + 1)); }
                            catch (RuleBroken) { }
                        }
                }
            }
            catch (Cant why) { context.ReportDiagnostic(Diagnostic.Create(Left, type.Locations[0], type.Name, why.Message)); }
        }
    }
}

/// <summary>What code uses besides its arguments. The bits match Uphold.Effect.</summary>
internal static class Outside
{
    public static (string? What, int Bit) Of(IMethodSymbol m)
    {
        var (space, type, name) = (m.ContainingNamespace?.ToDisplayString(), m.ContainingType?.Name, m.Name);
        return (space, type) switch
        {
            ("System", "DateTime" or "DateTimeOffset") when name is "get_Now" or "get_UtcNow" or "get_Today" => ("the clock", 16),
            ("System", "Environment") when name.StartsWith("get_TickCount", StringComparison.Ordinal) => ("the clock", 16),
            ("System", "TimeProvider") when name == "get_System" => ("the clock", 16),
            ("System.Diagnostics", "Stopwatch") => ("the clock", 16),
            ("System", "Environment") when name is not ("get_NewLine" or "get_ProcessorCount" or "get_CurrentManagedThreadId") => ("the environment", 8),
            ("System", "Console") when name.StartsWith("Read", StringComparison.Ordinal) || name == "get_In" => ("the environment", 8),
            ("System", "Random") when name == "get_Shared" || m.MethodKind == MethodKind.Constructor && m.Parameters.Length == 0 => ("chance", 32),
            ("System", "Guid") when name is "NewGuid" or "CreateVersion7" => ("chance", 32),
            ("System.Security.Cryptography", "RandomNumberGenerator") => ("chance", 32),
            ("System.IO", "File" or "Directory" or "FileInfo" or "DirectoryInfo" or "FileStream") => ("files", 1),
            ("System.IO", "Path") when name is "GetTempFileName" => ("files", 1),
            ("System.Diagnostics", "Process") => ("other programs", 4),
            ({ } s, not ("WebUtility" or "IPAddress" or "HttpStatusCode")) when s.StartsWith("System.Net", StringComparison.Ordinal) => ("the network", 2),
            _ => (null, 0),
        };
    }
}

/// <summary>Private rules and laws look unused to other analyzers. A checker calls them.</summary>
[DiagnosticAnalyzer(LanguageNames.CSharp)]
public sealed class UsedByTheChecker : DiagnosticSuppressor
{
    private static readonly ImmutableArray<SuppressionDescriptor> All = new[] { "IDE0051", "IDE0052", "CA1811", "CA1823", "S1144" }.Select(id => new SuppressionDescriptor("UPHS" + id, id, "Uphold calls it")).ToImmutableArray();

    /// <inheritdoc/>
    public override ImmutableArray<SuppressionDescriptor> SupportedSuppressions => All;

    /// <inheritdoc/>
    public override void ReportSuppressions(SuppressionAnalysisContext context)
    {
        foreach (var d in context.ReportedDiagnostics)
        {
            if (d.Location.SourceTree is not { } tree) continue;
            var node = tree.GetRoot(context.CancellationToken).FindNode(d.Location.SourceSpan);
            if (node.FirstAncestorOrSelf<MemberDeclarationSyntax>() is { } member && context.GetSemanticModel(tree).GetDeclaredSymbol(member, context.CancellationToken)?.GetAttributes().Any(a => a.AttributeClass is { ContainingNamespace.Name: "Uphold", Name: "KeepsAttribute" or "LawAttribute" or "PromisesAttribute" }) == true)
                context.ReportSuppression(Suppression.Create(All.First(s => s.SuppressedDiagnosticId == d.Id), d));
        }
    }
}
