using System.Collections;
using System.Collections.Concurrent;
using System.Globalization;
using System.Linq.Expressions;
using System.Reflection;
using System.Runtime.CompilerServices;
using System.Text;
using Microsoft.CodeAnalysis;
using Microsoft.CodeAnalysis.CSharp.Syntax;
using Microsoft.CodeAnalysis.Operations;
using Binary = Microsoft.CodeAnalysis.Operations.BinaryOperatorKind;
using Unary = Microsoft.CodeAnalysis.Operations.UnaryOperatorKind;

namespace Uphold.Analyzers;

/// <summary>An exception inside the code that's being read.</summary>
internal sealed class Thrown(object value, ITypeSymbol? type, SyntaxNode at, bool chosen) : Exception
{
    public object Value => value; // an Exception, or a Thing for a kind that the code declares
    public ITypeSymbol? Type => type;
    public SyntaxNode At => at;
    /// <summary>Whether the code says throw, or tripped.</summary>
    public bool Chosen => chosen;
    public string Words => value is Exception e ? $"{e.GetType().Name}: {e.Message.Split('\n')[0].Trim()}" : $"{type!.Name}{(((Thing)value).Message is { } m ? $": {m}" : "")}";
}

/// <summary>A rule about how code runs that a case broke.</summary>
internal sealed class RuleBroken(string rule, string message, SyntaxNode at) : Exception(message)
{
    public string Rule => rule;
    public SyntaxNode At => at;
}

internal sealed class NotThisCase : Exception;

/// <summary>
/// Runs C# by reading it, one operation at a time, and stops after a number of steps. It never loads the code
/// into the compiler, and it calls only parts of .NET that work on values. Whatever it doesn't know, it leaves to the tests.
/// </summary>
internal sealed class Machine(Compilation compilation, INamedTypeSymbol? promise, INamedTypeSymbol? keeps, CancellationToken stop)
{
    private sealed class Box { public object? Value; }

    private sealed class Frame(IMethodSymbol method, object? self)
    {
        public IMethodSymbol Method => method;
        public object? Self => self;
        public Dictionary<ISymbol, Box> Locals = new(SymbolEqualityComparer.Default);
        public object? Result;
        public List<object?>? Yielded;
        public object? Access, Building, Matching;
        public Exception? Caught;
        public Frame Closed() => new(method, self) { Locals = new(Locals, SymbolEqualityComparer.Default), Access = Access, Building = Building };
    }

    private enum Next { Go, Break, Continue, Return }

    /// <summary>What a promise at the top of the method under test does. Null while a rule runs.</summary>
    public Func<IInvocationOperation, Func<IOperation, object?>, bool>? OnPromise { get; set; }
    public Func<string, object?>? OnBefore { get; set; }
    public int Steps { get; set; }

    private readonly Dictionary<SyntaxTree, SemanticModel> _models = [];
    private readonly Dictionary<ISymbol, IOperation?> _bodies = new(SymbolEqualityComparer.Default);
    private readonly Dictionary<ISymbol, object?> _statics = new(SymbolEqualityComparer.Default);

    // ---- types

    public bool IsWritten(ISymbol symbol) => SymbolEqualityComparer.Default.Equals(symbol.ContainingAssembly, compilation.Assembly);

    private static readonly ConcurrentDictionary<string, Type?> Known = new();
    private static readonly string[] Homes = [typeof(object).Assembly.GetName().Name!, typeof(Enumerable).Assembly.GetName().Name!, "System.Private.CoreLib", "System.Runtime", "System.Linq", "System.Collections", "System.Core", "System", "System.Text.RegularExpressions", "System.Private.Uri", "System.Runtime.Extensions", "System.Web.HttpUtility", "System.Collections.Immutable", "System.Runtime.Numerics", "System.Memory"];

    private static Type? Find(string name) => Known.GetOrAdd(name, n => { foreach (var home in Homes) if (Type.GetType($"{n}, {home}", false) is { } t) return t; return null; });

    public Type Map(ITypeSymbol type)
    {
        if (type is IArrayTypeSymbol array) return array.Rank == 1 ? Map(array.ElementType).MakeArrayType() : throw new Cant("it uses an array of several dimensions");
        if (type is not INamedTypeSymbol named) throw new Cant(type is ITypeParameterSymbol ? "it's generic" : $"it uses {type.ToDisplayString()}");
        if (IsWritten(type)) return type.TypeKind == TypeKind.Enum ? Map(named.EnumUnderlyingType!) : type.TypeKind == TypeKind.Delegate ? throw new Cant($"it uses the delegate {type.Name}") : typeof(Thing);
        if (named.IsAnonymousType) throw new Cant("it uses an anonymous type");
        if (named.IsTupleType) named = named.TupleUnderlyingType ?? named;
        var name = new StringBuilder(named.MetadataName);
        for (var outer = named.ContainingType; outer is not null; outer = outer.ContainingType) name.Insert(0, outer.MetadataName + "+");
        if (named.ContainingNamespace is { IsGlobalNamespace: false } space) name.Insert(0, space.ToDisplayString() + ".");
        var found = Find(name.ToString()) ?? throw new Cant($"it uses {named.Name}");
        if (named.ContainingType is { TypeArguments.Length: > 0 }) throw new Cant($"it uses {named.ToDisplayString()}");
        return named.TypeArguments.Length == 0 ? found : found.MakeGenericType(named.TypeArguments.Select(Map).ToArray());
    }

    private static readonly HashSet<string> Values = ["Math", "MathF", "String", "Char", "Boolean", "Convert", "Nullable", "Nullable`1", "HashCode", "StringComparer", "Array", "BitConverter", "TimeSpan", "DateOnly", "TimeOnly", "DateTimeOffset", "DateTime", "Version", "Uri", "Tuple", "Object", "ValueType", "Enum", "Int32", "Int64", "Int16", "Byte", "SByte", "UInt16", "UInt32", "UInt64", "Double", "Single", "Decimal", "Half", "Int128", "Guid", "IComparable`1", "IEquatable`1", "IComparable", "Index", "Range", "ArraySegment`1", "Lazy`1", "IDisposable"];

    private static bool Allowed(ITypeSymbol type, string member)
    {
        var space = type.ContainingNamespace?.ToDisplayString();
        if (space == "System") return (Values.Contains(type.MetadataName) || type.MetadataName.StartsWith("ValueTuple", StringComparison.Ordinal) || type.MetadataName.StartsWith("Tuple", StringComparison.Ordinal) || type.MetadataName.EndsWith("Exception", StringComparison.Ordinal) || type.TypeKind == TypeKind.Delegate)
            && !(type.Name is "DateTime" or "DateTimeOffset" && member is "get_Now" or "get_UtcNow" or "get_Today") && member is not ("NewGuid" or "GetType" or "CreateInstance" or "Intern");
        return space is "System.Linq" or "System.Collections.Generic" or "System.Collections" or "System.Text" or "System.Text.RegularExpressions" or "System.Numerics" or "System.Collections.Immutable" or "System.Collections.ObjectModel" || space == "System.Net" && type.Name == "WebUtility"
            || space == "System.Globalization" && type.Name is "CultureInfo" or "CharUnicodeInfo" && member is "get_InvariantCulture" or "GetUnicodeCategory";
    }

    private bool Fits(object? value, ITypeSymbol type)
    {
        if (value is null) return false;
        if (type is INamedTypeSymbol { OriginalDefinition.SpecialType: SpecialType.System_Nullable_T } maybe) type = maybe.TypeArguments[0];
        if (type.SpecialType == SpecialType.System_Object) return true;
        if (value is not Thing t) return (!IsWritten(type) || type.TypeKind == TypeKind.Enum) && Map(type).IsInstanceOfType(value);
        return IsA(t.Type, type);
    }

    private static bool IsA(ITypeSymbol? type, ITypeSymbol wanted)
    {
        for (var at = type; at is not null; at = at.BaseType) if (SymbolEqualityComparer.Default.Equals(at, wanted)) return true;
        return type?.AllInterfaces.Any(i => SymbolEqualityComparer.Default.Equals(i, wanted)) == true;
    }

    // ---- code

    private SemanticModel Model(SyntaxTree tree) => _models.TryGetValue(tree, out var m) ? m : _models[tree] = compilation.GetSemanticModel(tree);

    private IOperation? Body(IMethodSymbol method)
    {
        if (_bodies.TryGetValue(method, out var had)) return had;
        IOperation? body = null;
        foreach (var reference in method.DeclaringSyntaxReferences)
        {
            var node = reference.GetSyntax(stop);
            var model = Model(node.SyntaxTree);
            body = node switch
            {
                ArrowExpressionClauseSyntax arrow => model.GetOperation(arrow, stop),
                PropertyDeclarationSyntax { ExpressionBody: { } e } => model.GetOperation(e, stop),
                _ => model.GetOperation(node, stop),
            };
        }
        return _bodies[method] = body;
    }

    /// <summary>A method that the type itself writes out, and not one that the compiler adds.</summary>
    public IMethodSymbol? Written(INamedTypeSymbol type, string name, int count, bool typedFirst = false)
    {
        for (var at = type; at is not null && IsWritten(at); at = at.BaseType)
        {
            var all = at.GetMembers(name).OfType<IMethodSymbol>().Where(m => !m.IsImplicitlyDeclared && !m.IsStatic && m.Parameters.Length == count).ToList();
            if (typedFirst && all.FirstOrDefault(m => SymbolEqualityComparer.Default.Equals(m.Parameters[0].Type, at)) is { } typed) return typed;
            if (all.FirstOrDefault() is { } one) return one;
        }
        return null;
    }

    /// <summary>The source of a method and of the helpers it calls, for the numbers and words in them.</summary>
    public IEnumerable<SyntaxNode> Near(IEnumerable<ISymbol> from, int deep = 2)
    {
        var seen = new HashSet<ISymbol>(from, SymbolEqualityComparer.Default);
        var now = seen.ToList();
        for (var i = 0; i <= deep; i++)
        {
            var next = new List<ISymbol>();
            foreach (var node in now.SelectMany(s => s.DeclaringSyntaxReferences).Select(r => r.GetSyntax(stop)))
            {
                yield return node;
                if (i == deep) continue;
                var model = Model(node.SyntaxTree);
                foreach (var call in node.DescendantNodes().Where(n => n is InvocationExpressionSyntax))
                    if (model.GetSymbolInfo(call, stop).Symbol is { } called && IsWritten(called) && seen.Add(called)) next.Add(called);
            }
            now = next;
        }
    }

    private void Step()
    {
        if (++Steps % 256 == 0) stop.ThrowIfCancellationRequested();
        if (Steps > 400_000) throw new Cant("it takes more steps than the build allows");
        if (Steps % 16 == 0) try { RuntimeHelpers.EnsureSufficientExecutionStack(); } catch (InsufficientExecutionStackException) { throw new Cant("it calls itself too deeply for the build"); }
    }

    /// <summary>The first Keeps rule that a value breaks.</summary>
    public string? Broken(object? value)
    {
        if (keeps is null) return null;
        foreach (var v in value is Thing ? [value] : value is IEnumerable and not (string or IOnce) ? ((IEnumerable)value).Cast<object?>().Take(20) : [])
            if (v is Thing t)
                for (var type = t.Type; type is not null && IsWritten(type); type = type.BaseType)
                    foreach (var p in type.GetMembers().OfType<IPropertySymbol>())
                        if (p.GetAttributes().Any(a => SymbolEqualityComparer.Default.Equals(a.AttributeClass, keeps)) && Run(p.GetMethod!, t, []) is not true) return p.Name;
        return null;
    }

    // ---- running

    public object? Run(IMethodSymbol method, object? self, object?[] args)
    {
        Step();
        if (method.IsAsync) throw new Cant("it's async");
        if (method.IsGenericMethod || method.ContainingType is { TypeArguments.Length: > 0 }) throw new Cant("it's generic");
        if (method.Parameters.Any(p => p.RefKind != RefKind.None)) throw new Cant("it passes something by reference");
        var body = Body(method) ?? throw new Cant($"it calls {method.Name}, which has no body to read");
        var frame = new Frame(method, self);
        for (var i = 0; i < args.Length; i++) frame.Locals[method.Parameters[i]] = new() { Value = Copied(args[i]) };
        return Finish(frame, body, method);
    }

    private object? Finish(Frame frame, IOperation body, IMethodSymbol method)
    {
        var block = body is IMethodBodyBaseOperation b ? b.BlockBody ?? b.ExpressionBody : body;
        if (block is null) throw new Cant($"{method.Name} has no body to read");
        if (method is { ReturnType: INamedTypeSymbol { TypeArguments.Length: 1 } many } && block.Descendants().Any(o => o.Kind is OperationKind.YieldReturn or OperationKind.YieldBreak)) frame.Yielded = [];
        Do(block, frame);
        return frame.Yielded is null ? frame.Result : Pool.Collect(Map(((INamedTypeSymbol)method.ReturnType).TypeArguments[0]), frame.Yielded, "array");
    }

    private static object? Copied(object? value) => value is Thing { Type.IsValueType: true } t ? t.Copy() : value;

    public Thing New(INamedTypeSymbol type, IMethodSymbol maker, object?[] args)
    {
        Step();
        var thing = new Thing(type, this);
        Build(thing, type, maker, args);
        return thing;
    }

    private void Build(Thing thing, INamedTypeSymbol type, IMethodSymbol maker, object?[] args)
    {
        if (type.TypeArguments.Length > 0) throw new Cant($"{type.Name} is generic");
        if (maker.Parameters.Any(p => p.RefKind != RefKind.None)) throw new Cant("it passes something by reference");
        var frame = new Frame(maker, thing);
        for (var i = 0; i < args.Length; i++) frame.Locals[maker.Parameters[i]] = new() { Value = Copied(args[i]) };
        var body = maker.IsImplicitlyDeclared ? null : maker.DeclaringSyntaxReferences.Select(r => r.GetSyntax(stop)).FirstOrDefault();
        var toThis = body is ConstructorDeclarationSyntax { Initializer: { } i1 } && i1.ThisOrBaseKeyword.ValueText == "this";
        if (!toThis)
        {
            if (body is TypeDeclarationSyntax) // a primary constructor: its parameters live on in the value
                for (var i = 0; i < args.Length; i++)
                    if (type.IsRecord && type.GetMembers(maker.Parameters[i].Name).OfType<IPropertySymbol>().FirstOrDefault() is { } positional) thing.Fields[positional] = args[i];
                    else if (!type.IsRecord) thing.Fields[maker.Parameters[i]] = args[i];
            foreach (var member in type.GetMembers().Where(m => !m.IsStatic))
            {
                if (member is IFieldSymbol { IsImplicitlyDeclared: false } or IPropertySymbol { IsImplicitlyDeclared: false } && member.DeclaringSyntaxReferences.FirstOrDefault()?.GetSyntax(stop) is { } node)
                {
                    var starts = node switch { VariableDeclaratorSyntax v => v.Initializer, PropertyDeclarationSyntax p => p.Initializer, _ => null };
                    var of = member is IFieldSymbol f ? f.Type : ((IPropertySymbol)member).Type;
                    if (member is IPropertySymbol prop && !Auto(prop)) continue;
                    if (starts is not null) thing.Fields[member] = Eval(((ISymbolInitializerOperation)Model(node.SyntaxTree).GetOperation(starts, stop)!).Value, frame);
                    else if (!thing.Fields.ContainsKey(member)) thing.Fields[member] = Default(of);
                }
            }
        }
        var before = body switch
        {
            ConstructorDeclarationSyntax { Initializer: { } init } => Model(init.SyntaxTree).GetOperation(init, stop),
            TypeDeclarationSyntax { BaseList.Types: { } bases } when bases.OfType<PrimaryConstructorBaseTypeSyntax>().FirstOrDefault() is { } b => Model(b.SyntaxTree).GetOperation(b, stop),
            _ => null,
        };
        while (before is IExpressionStatementOperation e) before = e.Operation;
        if (before is IInvocationOperation call)
        {
            var given = Arguments(call.Arguments, call.TargetMethod, frame);
            if (IsWritten(call.TargetMethod.ContainingType)) Build(thing, call.TargetMethod.ContainingType, call.TargetMethod, given);
            else if (IsA(type, Known_("System.Exception"))) thing.Message = given.OfType<string>().FirstOrDefault();
            else if (call.TargetMethod.ContainingType.SpecialType != SpecialType.System_Object) throw new Cant($"{type.Name} builds on {call.TargetMethod.ContainingType.Name}");
        }
        else if (type.BaseType is { SpecialType: not (SpecialType.System_Object or SpecialType.System_ValueType) } parent)
        {
            if (IsWritten(parent)) Build(thing, parent, parent.InstanceConstructors.FirstOrDefault(c => c.Parameters.Length == 0) ?? throw new Cant($"it makes a {type.Name}"), []);
            else if (!IsA(type, Known_("System.Exception"))) throw new Cant($"{type.Name} builds on {parent.Name}");
        }
        if (body is ConstructorDeclarationSyntax && Body(maker) is IConstructorBodyOperation c && (c.BlockBody ?? c.ExpressionBody) is { } inside) Do(inside, frame);
    }

    private INamedTypeSymbol Known_(string name) => compilation.GetTypeByMetadataName(name) ?? throw new Cant($"there's no {name}");

    private static bool Auto(IPropertySymbol p) => p.ContainingType.GetMembers().OfType<IFieldSymbol>().Any(f => SymbolEqualityComparer.Default.Equals(f.AssociatedSymbol, p));

    private object? Default(ITypeSymbol type)
    {
        if (type.IsReferenceType || type.OriginalDefinition.SpecialType == SpecialType.System_Nullable_T) return null;
        if (type is ITypeParameterSymbol) throw new Cant("it's generic");
        if (type is { Name: "Shrinks", ContainingNamespace.Name: "Uphold" }) return null;
        if (IsWritten(type) && type.TypeKind != TypeKind.Enum)
        {
            var thing = new Thing((INamedTypeSymbol)type, this);
            foreach (var m in type.GetMembers().Where(m => !m.IsStatic && (m is IFieldSymbol { IsImplicitlyDeclared: false } || m is IPropertySymbol p && Auto(p)))) thing.Fields[m] = Default(m is IFieldSymbol f ? f.Type : ((IPropertySymbol)m).Type);
            return thing;
        }
        return Activator.CreateInstance(Map(type));
    }

    // ---- statements

    private Next Do(IOperation op, Frame f)
    {
        Step();
        switch (op)
        {
            case IBlockOperation block:
                foreach (var inner in block.Operations) if (Do(inner, f) is not Next.Go and var n) return n;
                return Next.Go;
            case IExpressionStatementOperation e:
                Eval(e.Operation, f);
                return Next.Go;
            case IVariableDeclarationGroupOperation group:
                foreach (var d in group.Declarations.SelectMany(d => d.Declarators))
                    f.Locals[d.Symbol] = new() { Value = d.GetVariableInitializer() is { } init ? Copied(Eval(init.Value, f)) : d.Symbol.Type.IsValueType && IsWritten(d.Symbol.Type) ? Default(d.Symbol.Type) : null };
                return Next.Go;
            case IReturnOperation { Kind: OperationKind.YieldReturn } y:
                f.Yielded!.Add(Eval(y.ReturnedValue!, f));
                return f.Yielded.Count > 10_000 ? throw new Cant("it hands out more than 10,000 items") : Next.Go;
            case IReturnOperation r:
                if (r.ReturnedValue is not null) f.Result = Copied(Eval(r.ReturnedValue, f));
                return Next.Return;
            case IConditionalOperation c:
                return Truth(c.Condition, f) ? Do(c.WhenTrue, f) : c.WhenFalse is not null ? Do(c.WhenFalse, f) : Next.Go;
            case IWhileLoopOperation w:
                if (!w.ConditionIsTop && Do(w.Body, f) is var first and not (Next.Go or Next.Continue)) return first == Next.Break ? Next.Go : first;
                while (Truth(w.Condition!, f) != w.ConditionIsUntil)
                    if (Do(w.Body, f) is var n and not (Next.Go or Next.Continue)) return n == Next.Break ? Next.Go : n;
                return Next.Go;
            case IForLoopOperation l:
                foreach (var b in l.Before) Do(b, f);
                while (l.Condition is null || Truth(l.Condition, f))
                {
                    if (Do(l.Body, f) is var n and not (Next.Go or Next.Continue)) return n == Next.Break ? Next.Go : n;
                    foreach (var b in l.AtLoopBottom) Do(b, f);
                }
                return Next.Go;
            case IForEachLoopOperation each:
                if (Eval(each.Collection, f) is not IEnumerable many) throw new Cant("it goes through something the build can't");
                return Each(many, each, f);
            case IBranchOperation { BranchKind: BranchKind.Break }: return Next.Break;
            case IBranchOperation { BranchKind: BranchKind.Continue }: return Next.Continue;
            case IEmptyOperation: return Next.Go;
            case ILocalFunctionOperation: return Next.Go;
            case ISwitchOperation s:
                return Switch(s, f);
            case ITryOperation t:
                return Try(t, f);
            case ILockOperation l: return Do(l.Body, f);
            case IUsingOperation u: throw new Cant("it opens something with using");
            case IThrowOperation t:
                Throw(t, f);
                return Next.Go;
            case ILabeledOperation or IBranchOperation: throw new Cant("it uses goto");
            case { Kind: OperationKind.YieldBreak }: return Next.Return;
        }
        Eval(op, f);
        return Next.Go;
    }

    private Next Each(IEnumerable many, IForEachLoopOperation each, Frame f)
    {
        var walk = Guarded(many.GetEnumerator, each.Syntax);
        while (Guarded(walk.MoveNext, each.Syntax))
        {
            Step();
            Assign(each.LoopControlVariable, walk.Current, f);
            if (Do(each.Body, f) is var n and not (Next.Go or Next.Continue)) return n == Next.Break ? Next.Go : n;
        }
        return Next.Go;
    }

    private Next Switch(ISwitchOperation s, Frame f)
    {
        var value = Eval(s.Value, f);
        ISwitchCaseOperation? chosen = null, other = null;
        foreach (var section in s.Cases)
        {
            foreach (var clause in section.Clauses)
            {
                if (clause is IDefaultCaseClauseOperation) other = section;
                else if (clause switch
                {
                    ISingleValueCaseClauseOperation one => Equals(value, Eval(one.Value, f)),
                    IPatternCaseClauseOperation p => Matches(p.Pattern, value, f) && (p.Guard is null || Truth(p.Guard, f)),
                    _ => throw new Cant("it uses a switch the build can't read"),
                }) { chosen = section; break; }
            }
            if (chosen is not null) break;
        }
        var picked = chosen ?? other;
        if (picked is null) return Next.Go;
        foreach (var inner in picked.Body)
            if (Do(inner, f) is not Next.Go and var n) return n == Next.Break ? Next.Go : n;
        return Next.Go;
    }

    private Next Try(ITryOperation t, Frame f)
    {
        Next done;
        try { done = Do(t.Body, f); }
        catch (Thrown e) when (t.Catches.FirstOrDefault(c => Catches(c, e, f)) is { } c)
        {
            done = Do(c.Handler, f, e);
        }
        finally
        {
            // A control exception of the machine itself has to get out without running more code.
        }
        if (t.Finally is not null && Do(t.Finally, f) is not Next.Go and var n) return n;
        return done;
    }

    private Next Do(IBlockOperation handler, Frame f, Thrown e)
    {
        var before = f.Caught;
        f.Caught = e;
        try { return Do(handler, f); } finally { f.Caught = before; }
    }

    private bool Catches(ICatchClauseOperation c, Thrown e, Frame f)
    {
        var wanted = c.ExceptionType;
        var fits = wanted.SpecialType == SpecialType.System_Object || wanted.ToDisplayString() == "System.Exception" || (e.Value is Exception real ? !IsWritten(wanted) && Map(wanted).IsInstanceOfType(real) : IsA(e.Type, wanted));
        if (!fits) return false;
        if (c.ExceptionDeclarationOrExpression is IVariableDeclaratorOperation d) f.Locals[d.Symbol] = new() { Value = e.Value };
        return c.Filter is null || Truth(c.Filter, f);
    }

    private void Throw(IThrowOperation t, Frame f)
    {
        if (t.Exception is null) throw f.Caught ?? throw new Cant("it throws again outside a catch");
        var made = t.Exception;
        while (made is IConversionOperation c) made = c.Operand;
        var value = Eval(made, f) ?? new NullReferenceException();
        throw new Thrown(value, made.Type, t.Syntax, true);
    }

    // ---- expressions

    private bool Truth(IOperation op, Frame f) => Eval(op, f) is true;

    private static T Guarded<T>(Func<T> run, SyntaxNode at)
    {
        try { return run(); }
        catch (Exception e) when (Unwrapped(e) is not (Thrown or Cant or RuleBroken or NotThisCase or OperationCanceledException) and var real) { throw new Thrown(real, null, at, false); }
        catch (TargetInvocationException e) when (Unwrapped(e) is var inner && inner != e) { System.Runtime.ExceptionServices.ExceptionDispatchInfo.Capture(inner).Throw(); throw; }
    }

    private static Exception Unwrapped(Exception e) => e is TargetInvocationException or AggregateException { InnerExceptions.Count: 1 } && e.InnerException is { } inner ? Unwrapped(inner) : e;

    private object? Eval(IOperation op, Frame f)
    {
        Step();
        if (op.ConstantValue is { HasValue: true, Value: var constant } && op is not IConversionOperation { Type.TypeKind: TypeKind.Enum })
            return constant is not null && op.Type is { TypeKind: TypeKind.Enum } named && !IsWritten(named) ? Enum.ToObject(Map(named), constant) : constant;
        switch (op)
        {
            case ILocalReferenceOperation l: return f.Locals.TryGetValue(l.Local, out var box) ? box.Value : throw new Cant($"{l.Local.Name} has no value yet");
            case IParameterReferenceOperation p:
                return f.Locals.TryGetValue(p.Parameter, out var given) ? given.Value : f.Self is Thing own && own.Fields.TryGetValue(p.Parameter, out var kept) ? kept : throw new Cant($"it reads {p.Parameter.Name} from outside");
            case IInstanceReferenceOperation i:
                return i.ReferenceKind switch { InstanceReferenceKind.ContainingTypeInstance => f.Self, InstanceReferenceKind.ImplicitReceiver => f.Building, InstanceReferenceKind.PatternInput => f.Matching, _ => throw new Cant("it uses an instance the build can't follow") };
            case IParenthesizedOperation p: return Eval(p.Operand, f);
            case IFieldReferenceOperation or IPropertyReferenceOperation or IArrayElementReferenceOperation or IImplicitIndexerReferenceOperation: return Place(op, f).Get();
            case ISimpleAssignmentOperation a: { var place = Place(a.Target, f); var value = Copied(Eval(a.Value, f)); place.Set(value); return value; }
            case ICompoundAssignmentOperation a:
            {
                var place = Place(a.Target, f);
                var (left, right) = (place.Get(), Eval(a.Value, f));
                if (a.OperatorMethod is not null && a.OperatorMethod.ContainingType.SpecialType is not (SpecialType.System_String or SpecialType.System_Decimal)) { var made = Invoke(a.OperatorMethod, null, [left, right], a.Syntax); place.Set(made); return made; }
                var working = a.InConversion.IsNumeric ? a.OperatorKind is Binary.LeftShift or Binary.RightShift ? a.Target.Type! : a.Value.Type! : a.Target.Type!;
                var result = Convert_(Combine(a.OperatorKind, Convert_(left, working, false, a.Syntax), right, working, a.IsChecked, a.Syntax), a.Target.Type!, a.IsChecked, a.Syntax);
                place.Set(result);
                return result;
            }
            case IIncrementOrDecrementOperation n:
            {
                var place = Place(n.Target, f);
                var old = place.Get();
                if (old is null) return null;
                var working = n.Target.Type!.SpecialType is SpecialType.System_Byte or SpecialType.System_SByte or SpecialType.System_Int16 or SpecialType.System_UInt16 or SpecialType.System_Char ? compilation.GetSpecialType(SpecialType.System_Int32) : n.Target.Type;
                var one = Convert_(1, working, false, n.Syntax);
                var next = Convert_(Combine(n.Kind == OperationKind.Increment ? Binary.Add : Binary.Subtract, Convert_(old, working, false, n.Syntax), one, working, n.IsChecked, n.Syntax), n.Target.Type, n.IsChecked, n.Syntax);
                place.Set(next);
                return n.IsPostfix ? old : next;
            }
            case ICoalesceAssignmentOperation c: { var place = Place(c.Target, f); if (place.Get() is { } there) return there; var value = Eval(c.Value, f); place.Set(value); return value; }
            case IDeconstructionAssignmentOperation d: { var value = Eval(d.Value, f); Assign(d.Target, value, f); return value; }
            case IBinaryOperation b: return Two(b, f);
            case IUnaryOperation u: return One(u, f);
            case IConversionOperation c: return Converted(c, f);
            case IConditionalOperation c: return Eval(Truth(c.Condition, f) ? c.WhenTrue : c.WhenFalse!, f);
            case ICoalesceOperation c: return Eval(c.Value, f) ?? Eval(c.WhenNull, f);
            case IConditionalAccessOperation c:
            {
                if (Eval(c.Operation, f) is not { } there) return null;
                var before = f.Access;
                f.Access = there;
                try { return Eval(c.WhenNotNull, f); } finally { f.Access = before; }
            }
            case IConditionalAccessInstanceOperation: return f.Access;
            case IInvocationOperation call: return Called(call, f);
            case IObjectCreationOperation made: return Created(made, f);
            case IArrayCreationOperation array:
            {
                if (array.DimensionSizes.Length != 1) throw new Cant("it uses an array of several dimensions");
                var item = Map(((IArrayTypeSymbol)array.Type!).ElementType);
                var size = Convert.ToInt64(Eval(array.DimensionSizes[0], f));
                if (size > 100_000) throw new Cant("it makes a large array");
                var made = Guarded(() => size < 0 ? throw new OverflowException("Arithmetic operation resulted in an overflow.") : Array.CreateInstance(item, size), array.Syntax);
                if (item == typeof(Thing) && ((IArrayTypeSymbol)array.Type).ElementType.IsValueType) for (var i = 0; i < size; i++) made.SetValue(Default(((IArrayTypeSymbol)array.Type).ElementType), i);
                var at = 0;
                if (array.Initializer is not null) foreach (var v in array.Initializer.ElementValues) made.SetValue(Eval(v, f), at++);
                return made;
            }
            case ITupleOperation t: return Activator.CreateInstance(Map(t.NaturalType ?? t.Type!), t.Elements.Select(e => Eval(e, f)).ToArray());
            case ITupleBinaryOperation t: return Equals(Eval(t.LeftOperand, f), Eval(t.RightOperand, f)) == (t.OperatorKind == Binary.Equals);
            case IIsTypeOperation i: return Fits(Eval(i.ValueOperand, f), i.TypeOperand) != i.IsNegated;
            case IIsPatternOperation p: return Matches(p.Pattern, Eval(p.Value, f), f);
            case ISwitchExpressionOperation s:
            {
                var value = Eval(s.Value, f);
                foreach (var arm in s.Arms) if (Matches(arm.Pattern, value, f) && (arm.Guard is null || Truth(arm.Guard, f))) return Eval(arm.Value, f);
                throw new Thrown(new InvalidOperationException($"no arm of the switch takes {Show.Value(value)}"), null, s.Syntax, false);
            }
            case IInterpolatedStringOperation s: return Text(s, f);
            case IDefaultValueOperation d: return Default(d.Type!);
            case IDelegateCreationOperation d: return Function(d, f);
            case IThrowOperation t: Throw(t, f); return null;
            case IObjectOrCollectionInitializerOperation or IMemberInitializerOperation: throw new Cant("it fills in an object in a way the build can't read");
            case IDiscardOperation: return null;
            case IExpressionStatementOperation e: return Eval(e.Operation, f);
            case IReturnOperation or IBlockOperation: Do(op, f); return null;
            case IArgumentOperation a: return Eval(a.Value, f);
            case IWithOperation w when Eval(w.Operand, f) is Thing old:
            {
                var made = old.Copy();
                Fill(w.Initializer, made, f);
                return made;
            }
        }
        if (op.Syntax is CollectionExpressionSyntax) return Collected(op, f);
        throw new Cant($"it uses {op.Kind}, which the build can't read");
    }

    private object Collected(IOperation op, Frame f)
    {
        var item = op.Type is IArrayTypeSymbol a ? a.ElementType : op.Type is INamedTypeSymbol { TypeArguments.Length: 1 } only ? only.TypeArguments[0] : throw new Cant("it uses a collection the build can't make");
        var items = new List<object?>();
        foreach (var child in op.ChildOperations)
            if (child.Syntax is SpreadElementSyntax) items.AddRange((Eval(child.ChildOperations.First(), f) as IEnumerable ?? throw new Cant("it spreads something")).Cast<object?>());
            else items.Add(Eval(child, f));
        var name = op.Type.MetadataName;
        return Pool.Collect(Map(item), items, op.Type is IArrayTypeSymbol || name is "IEnumerable`1" or "IReadOnlyList`1" or "IReadOnlyCollection`1" ? "array" : name is "List`1" or "IList`1" or "ICollection`1" ? "list" : name == "HashSet`1" ? "set" : throw new Cant($"it makes a {op.Type.Name}"));
    }

    private readonly record struct Spot(Func<object?> Get, Action<object?> Set);

    private Spot Place(IOperation op, Frame f)
    {
        switch (op)
        {
            case ILocalReferenceOperation l:
                if (!f.Locals.TryGetValue(l.Local, out var box) || l.IsDeclaration) box = f.Locals[l.Local] = new();
                return new(() => box.Value, v => box.Value = v);
            case IParameterReferenceOperation p:
                if (f.Locals.TryGetValue(p.Parameter, out var given)) return new(() => given.Value, v => given.Value = v);
                var owner = f.Self as Thing ?? throw new Cant($"it changes {p.Parameter.Name} from outside");
                return new(() => owner.Fields[p.Parameter], v => owner.Fields[p.Parameter] = v);
            case IDeclarationExpressionOperation d: return Place(d.Expression, f);
            case IDiscardOperation: return new(() => null, _ => { });
            case IFieldReferenceOperation r:
            {
                if (r.Field.IsStatic) return new(() => Static(r.Field), _ => throw new Cant($"it changes {r.Field.Name}, which every caller shares"));
                var on = Eval(r.Instance!, f) ?? throw new Thrown(new NullReferenceException(), null, r.Syntax, false);
                if (on is Thing t) return new(() => t.Fields.TryGetValue(r.Field, out var v) ? v : Default(r.Field.Type), v => t.Fields[r.Field] = v);
                var name = r.Field.CorrespondingTupleField?.Name ?? r.Field.Name;
                var real = on.GetType().GetField(name) ?? throw new Cant($"it reads {name}");
                return new(() => real.GetValue(on), v => real.SetValue(on, v));
            }
            case IPropertyReferenceOperation r:
            {
                var args = Arguments(r.Arguments, null, f);
                if (r.Property.IsStatic && IsWritten(r.Property) && Auto(r.Property)) return new(() => Static(r.Property), _ => throw new Cant($"it changes {r.Property.Name}, which every caller shares"));
                var on = r.Instance is null ? null : Eval(r.Instance, f) ?? throw new Thrown(new NullReferenceException(), null, r.Syntax, false);
                if (on is Thing t)
                {
                    var property = Real(r.Property, t.Type);
                    if (!IsWritten(property)) return property.Name == "Message" ? new(() => t.Message, _ => { }) : throw new Cant($"it reads {property.Name}");
                    if (Auto(property) || !property.DeclaringSyntaxReferences.Any(s => s.GetSyntax(stop) is PropertyDeclarationSyntax or IndexerDeclarationSyntax))
                        return new(() => t.Fields.TryGetValue(property, out var v) ? v : throw new Cant($"it reads {property.Name}"), v => t.Fields[property] = v);
                    return new(() => Run(property.GetMethod!, t, args), v => Run(property.SetMethod!, t, [.. args, v]));
                }
                if (IsWritten(r.Property)) return new(() => Run(r.Property.GetMethod!, on, args), v => Run(r.Property.SetMethod!, on, [.. args, v]));
                return new(() => Outside(r.Property.GetMethod!, on, args, r.Syntax), v => Outside(r.Property.SetMethod!, on, [.. args, v], r.Syntax));
            }
            case IArrayElementReferenceOperation r:
            {
                if (r.Indices.Length != 1) throw new Cant("it uses an array of several dimensions");
                var array = (Array?)Eval(r.ArrayReference, f) ?? throw new Thrown(new NullReferenceException(), null, r.Syntax, false);
                var index = Eval(r.Indices[0], f);
                if (index is not (int or long or uint or short or byte)) throw new Cant("it cuts an array with a range");
                var at = Convert.ToInt64(index);
                object? Check() => at < 0 || at >= array.Length ? throw new Thrown(new IndexOutOfRangeException("Index was outside the bounds of the array."), null, r.Syntax, false) : null;
                return new(() => { Check(); return array.GetValue(at); }, v => { Check(); array.SetValue(v, at); });
            }
            case IImplicitIndexerReferenceOperation: throw new Cant("it counts from the end with ^ or cuts with ..");
            case IConversionOperation c: return Place(c.Operand, f);
        }
        throw new Cant($"it assigns to {op.Kind}");
    }

    private static IPropertySymbol Real(IPropertySymbol wanted, INamedTypeSymbol type)
    {
        if (wanted.ContainingType.TypeKind == TypeKind.Interface) return type.FindImplementationForInterfaceMember(wanted) as IPropertySymbol ?? wanted;
        if (wanted is { IsVirtual: false, IsAbstract: false, IsOverride: false }) return wanted;
        for (var at = type; at is not null; at = at.BaseType)
            foreach (var p in at.GetMembers(wanted.Name).OfType<IPropertySymbol>())
                for (var o = p; o is not null; o = o.OverriddenProperty) if (SymbolEqualityComparer.Default.Equals(o, wanted)) return p;
        return wanted;
    }

    private static IMethodSymbol Real(IMethodSymbol wanted, INamedTypeSymbol type)
    {
        if (wanted.ContainingType.TypeKind == TypeKind.Interface) return type.FindImplementationForInterfaceMember(wanted) as IMethodSymbol ?? wanted;
        if (wanted is { IsVirtual: false, IsAbstract: false, IsOverride: false }) return wanted;
        for (var at = type; at is not null; at = at.BaseType)
            foreach (var m in at.GetMembers(wanted.Name).OfType<IMethodSymbol>())
                for (var o = m; o is not null; o = o.OverriddenMethod) if (SymbolEqualityComparer.Default.Equals(o, wanted)) return m;
        return wanted;
    }

    private object? Static(ISymbol symbol)
    {
        if (symbol is IFieldSymbol { HasConstantValue: true } c) return c.ConstantValue;
        if (!IsWritten(symbol)) return symbol is IFieldSymbol f && Allowed(f.ContainingType, f.Name) ? Map(f.ContainingType).GetField(f.Name)?.GetValue(null) : throw new Cant($"it reads {symbol.ContainingType.Name}.{symbol.Name}");
        if (_statics.TryGetValue(symbol, out var had)) return had;
        if (symbol is IFieldSymbol { IsReadOnly: false } or IPropertySymbol { SetMethod: not null }) throw new Cant($"it reads {symbol.Name}, which other code can change");
        var node = symbol.DeclaringSyntaxReferences[0].GetSyntax(stop);
        var starts = node switch { VariableDeclaratorSyntax v => v.Initializer, PropertyDeclarationSyntax p => p.Initializer, _ => null } ?? throw new Cant($"{symbol.Name} is set somewhere the build doesn't read");
        return _statics[symbol] = Eval(((ISymbolInitializerOperation)Model(node.SyntaxTree).GetOperation(starts, stop)!).Value, new Frame(null!, null));
    }

    private void Assign(IOperation target, object? value, Frame f)
    {
        switch (target)
        {
            case IVariableDeclaratorOperation d: f.Locals[d.Symbol] = new() { Value = Copied(value) }; return;
            case IDeclarationExpressionOperation { Expression: ITupleOperation inner }: Assign(inner, value, f); return;
            case ITupleOperation t:
                var parts = value switch
                {
                    not null when Tuples.Parts(value) is { } many => many,
                    Thing { Type.IsRecord: true } r => r.Type.InstanceConstructors.First(c => c.Parameters.Length == t.Elements.Length).Parameters.Select(p => r.Fields[r.Type.GetMembers(p.Name).First(m => m is IPropertySymbol)]).ToList(),
                    not null when value.GetType() is { IsGenericType: true } k && k.GetGenericTypeDefinition() == typeof(KeyValuePair<,>) => [k.GetProperty("Key")!.GetValue(value), k.GetProperty("Value")!.GetValue(value)],
                    _ => throw new Cant("it takes something apart that the build can't"),
                };
                for (var i = 0; i < parts.Count; i++) Assign(t.Elements[i], parts[i], f);
                return;
            case ILocalReferenceOperation { IsDeclaration: true } l: f.Locals[l.Local] = new() { Value = value }; return;
        }
        Place(target, f).Set(Copied(value));
    }

    // ---- operators

    private static readonly ConcurrentDictionary<(object, Type, Type, bool), Func<object?, object?, object?>> Operators = new();

    private object? Two(IBinaryOperation b, Frame f)
    {
        if (b.OperatorKind is Binary.ConditionalAnd or Binary.ConditionalOr)
        {
            if (b.OperatorMethod is not null || b.IsLifted) throw new Cant("it uses && on its own type");
            return b.OperatorKind == Binary.ConditionalAnd ? Truth(b.LeftOperand, f) && Truth(b.RightOperand, f) : Truth(b.LeftOperand, f) || Truth(b.RightOperand, f);
        }
        var (left, right) = (Eval(b.LeftOperand, f), Eval(b.RightOperand, f));
        if (b.IsLifted && (left is null || right is null))
            return b.OperatorKind switch
            {
                Binary.Equals => left is null && right is null, Binary.NotEquals => !(left is null && right is null),
                Binary.LessThan or Binary.GreaterThan or Binary.LessThanOrEqual or Binary.GreaterThanOrEqual => false,
                Binary.And or Binary.Or when b.Type is INamedTypeSymbol { TypeArguments.Length: 1 } bools && bools.TypeArguments[0].SpecialType == SpecialType.System_Boolean => throw new Cant("it uses & on bool?"),
                _ => null,
            };
        if (b.OperatorMethod is { } own && own.ContainingType.SpecialType is not (SpecialType.System_String or SpecialType.System_Decimal))
        {
            if (own.IsImplicitlyDeclared || IsWritten(own) && own.ContainingType.IsRecord && Body(own) is null) return Equals(left, right) == (b.OperatorKind == Binary.Equals);
            return Invoke(own, null, [left, right], b.Syntax);
        }
        return Combine(b.OperatorKind, left, right, b.OperatorKind is Binary.LeftShift or Binary.RightShift ? b.LeftOperand.Type! : b.LeftOperand.Type ?? b.RightOperand.Type!, b.IsChecked, b.Syntax);
    }

    private object? Combine(Binary kind, object? left, object? right, ITypeSymbol type, bool isChecked, SyntaxNode at)
    {
        if (kind is Binary.Add or Binary.Concatenate && (left is string || right is string || type.SpecialType == SpecialType.System_String))
        {
            var text = Words(left) + Words(right);
            return text.Length > 1_000_000 ? throw new Cant("it builds a long text") : text;
        }
        if (left is Delegate || right is Delegate) throw new Cant("it combines functions");
        if (kind is Binary.Equals or Binary.NotEquals && (left is null || right is null || !left.GetType().IsValueType && left is not string)) return ReferenceEquals(left, right) == (kind == Binary.Equals);
        if (left is null || right is null) throw new Thrown(new NullReferenceException(), null, at, false);
        var run = Operators.GetOrAdd((kind, left.GetType(), right.GetType(), isChecked), static key =>
        {
            var (l, r) = (Expression.Parameter(typeof(object)), Expression.Parameter(typeof(object)));
            Expression a = Expression.Convert(l, key.Item2), b = Expression.Convert(r, key.Item3);
            if (key.Item2.IsEnum) { a = Expression.Convert(a, Enum.GetUnderlyingType(key.Item2)); }
            if (key.Item3.IsEnum) { b = Expression.Convert(b, Enum.GetUnderlyingType(key.Item3)); }
            var c = key.Item4;
            Expression made = (Binary)key.Item1 switch
            {
                Binary.Add => c ? Expression.AddChecked(a, b) : Expression.Add(a, b),
                Binary.Subtract => c ? Expression.SubtractChecked(a, b) : Expression.Subtract(a, b),
                Binary.Multiply => c ? Expression.MultiplyChecked(a, b) : Expression.Multiply(a, b),
                Binary.Divide => Expression.Divide(a, b), Binary.Remainder => Expression.Modulo(a, b),
                Binary.LeftShift => Expression.LeftShift(a, b), Binary.RightShift => Expression.RightShift(a, b),
                Binary.And => Expression.And(a, b), Binary.Or => Expression.Or(a, b), Binary.ExclusiveOr => Expression.ExclusiveOr(a, b),
                Binary.Equals => Expression.Equal(a, b), Binary.NotEquals => Expression.NotEqual(a, b),
                Binary.LessThan => Expression.LessThan(a, b), Binary.LessThanOrEqual => Expression.LessThanOrEqual(a, b),
                Binary.GreaterThan => Expression.GreaterThan(a, b), Binary.GreaterThanOrEqual => Expression.GreaterThanOrEqual(a, b),
                _ => throw new Cant($"it uses the operator {key.Item1}"),
            };
            if (key.Item2.IsEnum && made.Type != typeof(bool) && key.Item2 == key.Item3) made = Expression.Convert(made, key.Item2);
            return Expression.Lambda<Func<object?, object?, object?>>(Expression.Convert(made, typeof(object)), l, r).Compile();
        });
        return Guarded(() => run(left, right), at);
    }

    private string Words(object? value) => value switch { null => "", string s => s, IFormattable n => n.ToString(null, CultureInfo.InvariantCulture), _ => value.ToString() ?? "" };

    private object? One(IUnaryOperation u, Frame f)
    {
        var value = Eval(u.Operand, f);
        if (u.OperatorMethod is { } own && own.ContainingType.SpecialType != SpecialType.System_Decimal) return Invoke(own, null, [value], u.Syntax);
        if (value is null) return null;
        return u.OperatorKind switch
        {
            Unary.Not when value is bool b => !b,
            Unary.Plus => value,
            Unary.Minus when value is decimal m => -m,
            Unary.Minus => Combine(Binary.Subtract, Convert_(0, u.Type!, false, u.Syntax), value, u.Type!, u.IsChecked, u.Syntax) is double d && d == 0 ? -0.0 : Combine(Binary.Subtract, Convert_(0, u.Type!, false, u.Syntax), value, u.Type!, u.IsChecked, u.Syntax),
            Unary.BitwiseNegation => Combine(Binary.ExclusiveOr, value, Convert_(-1, u.Type!, false, u.Syntax), u.Type!, false, u.Syntax),
            _ => throw new Cant(u.OperatorKind == Unary.Hat ? "it counts from the end with ^" : $"it uses the operator {u.OperatorKind}"),
        };
    }

    private object? Converted(IConversionOperation c, Frame f)
    {
        var value = Eval(c.Operand, f);
        if (c.OperatorMethod is { } own)
        {
            if (c.Type is { Name: "ReadOnlySpan" or "Span" } && value is Array) return value; // read as the array it came from
            return own.ContainingType.SpecialType == SpecialType.System_Decimal ? Convert_(value, c.Type!, c.IsChecked, c.Syntax) : Invoke(own, null, [value], c.Syntax);
        }
        if (c.Type is { Name: "ReadOnlySpan" or "Span" }) return value is Array ? value : throw new Cant("it uses a span");
        if (c.IsTryCast) return Fits(value, c.Type!) ? value : null;
        if (c.Conversion.IsNumeric || c.Type!.TypeKind == TypeKind.Enum || c.Operand.Type?.TypeKind == TypeKind.Enum) return Convert_(value, c.Type!, c.IsChecked, c.Syntax);
        if (c.Conversion.IsNullable)
        {
            if (value is null) return c.Type.OriginalDefinition.SpecialType == SpecialType.System_Nullable_T ? null : throw new Thrown(new InvalidOperationException("Nullable object must have a value."), null, c.Syntax, false);
            return Convert_(value, c.Type, c.IsChecked, c.Syntax);
        }
        if (value is not null && !c.Conversion.IsIdentity && !c.IsImplicit && c.Type.TypeKind != TypeKind.TypeParameter && !Fits(value, c.Type)) throw new Thrown(new InvalidCastException($"a {c.Operand.Type?.Name} isn't a {c.Type.Name}"), null, c.Syntax, false);
        return Copied(value);
    }

    private object? Convert_(object? value, ITypeSymbol to, bool isChecked, SyntaxNode at)
    {
        if (to is INamedTypeSymbol { OriginalDefinition.SpecialType: SpecialType.System_Nullable_T } maybe) to = maybe.TypeArguments[0];
        if (value is null || value is Thing || value is string || value is bool || !value.GetType().IsValueType) return value;
        var type = Map(to);
        if (value.GetType() == type || !type.IsValueType || Tuples.Parts(value) is not null) return value;
        var run = Operators.GetOrAdd(("convert", value.GetType(), type, isChecked), static key =>
        {
            var v = Expression.Parameter(typeof(object));
            var unused = Expression.Parameter(typeof(object));
            var from = Expression.Convert(v, key.Item2);
            return Expression.Lambda<Func<object?, object?, object?>>(Expression.Convert(key.Item4 ? Expression.ConvertChecked(from, key.Item3) : Expression.Convert(from, key.Item3), typeof(object)), v, unused).Compile();
        });
        return Guarded(() => run(value, null), at);
    }

    private string Text(IInterpolatedStringOperation s, Frame f)
    {
        var text = new StringBuilder();
        foreach (var part in s.Parts)
        {
            if (part is IInterpolatedStringTextOperation t) text.Append(Eval(t.Text, f));
            else if (part is IInterpolationOperation i)
            {
                var value = Eval(i.Expression, f);
                var format = i.FormatString is null ? null : (string?)Eval(i.FormatString, f);
                if (format is null && value is double or float or decimal or DateTime) throw new Cant("it writes a number the way the reader's country does");
                var word = value is IFormattable n ? n.ToString(format, CultureInfo.InvariantCulture) : Words(value);
                if (i.Alignment is not null && Eval(i.Alignment, f) is int width) word = width < 0 ? word.PadRight(-width) : word.PadLeft(width);
                text.Append(word);
            }
            else throw new Cant("it formats a text in a way the build can't read");
        }
        return text.ToString();
    }

    private bool Matches(IPatternOperation pattern, object? value, Frame f)
    {
        Step();
        switch (pattern)
        {
            case IDiscardPatternOperation: return true;
            case IConstantPatternOperation c: { var wanted = Eval(c.Value, f); return wanted is null ? value is null : value is not null && Equals(value is Thing ? value : Convert_(wanted, c.Value.Type!, false, c.Syntax), value) ; }
            case INegatedPatternOperation n: return !Matches(n.Pattern, value, f);
            case IBinaryPatternOperation b: return b.OperatorKind == Binary.And ? Matches(b.LeftPattern, value, f) && Matches(b.RightPattern, value, f) : Matches(b.LeftPattern, value, f) || Matches(b.RightPattern, value, f);
            case IRelationalPatternOperation r: return value is not null && Combine(r.OperatorKind, value, Eval(r.Value, f), r.Value.Type!, false, r.Syntax) is true;
            case ITypePatternOperation t: return Fits(value, t.MatchedType);
            case IDeclarationPatternOperation d:
                if (!(d.MatchesNull || Fits(value, d.MatchedType!))) return false;
                if (d.DeclaredSymbol is not null) f.Locals[d.DeclaredSymbol] = new() { Value = value };
                return true;
            case IRecursivePatternOperation r:
                if (value is null || !Fits(value, r.MatchedType)) return false;
                if (r.DeconstructionSubpatterns.Length > 0)
                {
                    if (Tuples.Parts(value) is not { } t || t.Count != r.DeconstructionSubpatterns.Length) throw new Cant("it takes a value apart in a pattern");
                    for (var i = 0; i < t.Count; i++) if (!Matches(r.DeconstructionSubpatterns[i], t[i], f)) return false;
                }
                foreach (var p in r.PropertySubpatterns)
                {
                    var before = f.Matching;
                    f.Matching = value;
                    object? inside;
                    try { inside = Eval(p.Member, f); } finally { f.Matching = before; }
                    if (!Matches(p.Pattern, inside, f)) return false;
                }
                if (r.DeclaredSymbol is not null) f.Locals[r.DeclaredSymbol] = new() { Value = value };
                return true;
        }
        throw new Cant("it uses a pattern the build can't read");
    }

    // ---- calls

    private object?[] Arguments(IEnumerable<IArgumentOperation> given, IMethodSymbol? method, Frame f)
    {
        var all = given.ToList();
        var args = new object?[method?.Parameters.Length ?? all.Count];
        foreach (var a in all) args[a.Parameter?.Ordinal ?? 0] = a.Parameter is not { RefKind: RefKind.Ref or RefKind.Out } ? Eval(a.Value, f) : null;
        return args;
    }

    private object? Called(IInvocationOperation call, Frame f)
    {
        var method = call.TargetMethod;
        if (promise is not null && SymbolEqualityComparer.Default.Equals(method.ContainingType, promise))
        {
            if (method.Name == "Before") return OnBefore is not null ? OnBefore(call.Arguments[0].Value.Syntax.ToString().Trim()) : Eval(call.Arguments[0].Value, f);
            if (OnPromise is not null) { if (OnPromise(call, o => Eval(o, f))) return null; }
            if (method.Name == "Requires" && Eval(call.Arguments[0].Value, f) is false) throw new RuleBroken("requires", $"it calls {f.Method.Name} against what that requires: {call.Arguments[0].Value.Syntax}", call.Syntax);
            return null;
        }
        if (method.ContainingType is { Name: "Shrinks" } shrinks && SymbolEqualityComparer.Default.Equals(shrinks.ContainingAssembly, promise?.ContainingAssembly)) return Shrink(call, f);
        if (method is { ContainingType.Name: "Debug", Name: "Assert" }) return Truth(call.Arguments[0].Value, f) ? null : throw new RuleBroken(call.Arguments.Length > 1 && call.Arguments[1].Value.ConstantValue is { HasValue: true, Value: string s } && !call.Arguments[1].IsImplicit ? s : call.Arguments[0].Value.Syntax.ToString(), "a Debug.Assert is false", call.Syntax);

        if (method.MethodKind == MethodKind.LocalFunction)
        {
            var inner = f.Closed();
            var given = Arguments(call.Arguments, method, f);
            if (method.IsAsync || method.IsGenericMethod || method.Parameters.Any(p => p.RefKind != RefKind.None)) throw new Cant("it has a local function the build can't read");
            for (var i = 0; i < given.Length; i++) inner.Locals[method.Parameters[i]] = new() { Value = given[i] };
            var found = (ILocalFunctionOperation)Body(method)!;
            return Finish(inner, found.Body ?? throw new Cant("a local function has no body"), method);
        }
        var self = call.Instance is null ? null : Eval(call.Instance, f) ?? throw new Thrown(new NullReferenceException(), null, call.Syntax, false);
        var args = Arguments(call.Arguments, method, f);
        var byRef = call.Arguments.Where(a => a.Parameter is { RefKind: RefKind.Ref or RefKind.Out }).ToList();
        if (byRef.Count > 0 && IsWritten(method)) throw new Cant("it passes something by reference");
        foreach (var a in byRef) if (a.Parameter!.RefKind == RefKind.Ref) args[a.Parameter.Ordinal] = Place(a.Value, f).Get();
        var result = Invoke(method, self, args, call.Syntax);
        foreach (var a in byRef) Assign(a.Value, args[a.Parameter!.Ordinal], f);
        return result;
    }

    private object? Shrink(IInvocationOperation call, Frame f)
    {
        var place = Place(call.Instance!, f);
        var left = Convert.ToInt64(Eval(call.Arguments[0].Value, f), CultureInfo.InvariantCulture);
        if (place.Get() is long last && left >= last) throw new RuleBroken("shrinks", $"it didn't go down: {last}, then {left}", call.Syntax);
        if (left < 0) throw new RuleBroken("shrinks", $"it went below 0, to {left}", call.Syntax);
        place.Set(left);
        return null;
    }

    private object? Invoke(IMethodSymbol method, object? self, object?[] args, SyntaxNode at)
    {
        if (self is Thing t)
        {
            method = Real(method, t.Type);
            if (method.Name == "Equals" && args.Length == 1 && (method.IsImplicitlyDeclared || !IsWritten(method))) return t.Equals(args[0]);
            if (method.Name == "GetHashCode" && !IsWritten(method)) return t.GetHashCode();
            if (method.Name == "ToString" && args.Length == 0 && (method.IsImplicitlyDeclared || !IsWritten(method))) return t.ToString();
        }
        if (method is { MethodKind: MethodKind.DelegateInvoke } && self is Delegate d) return Guarded(() => d.DynamicInvoke(args), at);
        if (IsWritten(method)) return Run(method, self, args);
        return Outside(method, self, args, at);
    }

    /// <summary>A method of .NET itself. Only ones that work on values run, and none with a very large count.</summary>
    private object? Outside(IMethodSymbol method, object? self, object?[] args, SyntaxNode at)
    {
        if (method.ContainingType.Name == "MemoryExtensions" && args[0] is Array first)
        {
            var name = method.Name is "Contains" or "SequenceEqual" && args.Length == 2 ? method.Name : throw new Cant($"it uses a span's {method.Name}");
            var item = first.GetType().GetElementType()!;
            var plain = typeof(Enumerable).GetMethods().First(m => m.Name == name && m.GetParameters().Length == 2).MakeGenericMethod(item);
            return Guarded(() => plain.Invoke(null, args), at);
        }
        if (!Allowed(method.ContainingType, method.Name)) throw new Cant($"it calls {method.ContainingType.Name}.{Plain(method)}");
        if (args.Any(a => a is > 100_000) && method.ContainingType.Name is "String" or "StringBuilder" or "Enumerable" or "List" or "Array" or "Dictionary" or "HashSet") throw new Cant("it makes something large");
        if (self is Thing) throw new Cant($"it calls {method.ContainingType.Name}.{Plain(method)} on its own type");
        if (args.Length == 0 && method.Name == "ToString" && self is double or float or decimal or DateTime) throw new Cant("it writes a number the way the reader's country does");
        var real = Resolve(method);
        var before = Steps;
        var result = Guarded(() => real is ConstructorInfo c ? c.Invoke(args) : real.Invoke(self, args), at, method.Name.StartsWith("ThrowIf", StringComparison.Ordinal));
        if (result is IEnumerable and not (string or ICollection) && result.GetType() is { IsPublic: false } && result is not IOnce && method.ContainingNamespace.Name == "Linq" && method.Name is "Repeat" or "Range" && args.OfType<int>().LastOrDefault() > 100_000) throw new Cant("it makes something large");
        return result;
    }

    private static T Guarded<T>(Func<T> run, SyntaxNode at, bool chosen)
    {
        try { return Guarded(run, at); }
        catch (Thrown e) when (chosen && !e.Chosen) { throw new Thrown(e.Value, null, at, true); }
    }

    private static string Plain(IMethodSymbol m) => m.AssociatedSymbol?.Name ?? (m.MethodKind == MethodKind.Constructor ? "new" : m.Name);

    private readonly Dictionary<ISymbol, MethodBase> _outside = new(SymbolEqualityComparer.Default);

    private MethodBase Resolve(IMethodSymbol method)
    {
        if (_outside.TryGetValue(method, out var had)) return had;
        var type = Map(method.ContainingType);
        var wanted = method.Parameters.Select(p => p.RefKind is RefKind.Ref or RefKind.Out or RefKind.In ? Map(p.Type).MakeByRefType() : p.Type is { Name: "ReadOnlySpan" or "Span" } ? throw new Cant("it uses a span") : Map(p.Type)).ToArray();
        MethodBase? found = method.MethodKind == MethodKind.Constructor ? type.GetConstructor(wanted) : null;
        if (found is null && method.MethodKind != MethodKind.Constructor)
            foreach (var type1 in new[] { type }.Concat(type.IsInterface ? type.GetInterfaces() : []))
                foreach (var m in type1.GetMethods(BindingFlags.Public | BindingFlags.Static | BindingFlags.Instance).Where(m => m.Name == method.MetadataName))
                {
                    var real = m;
                    if (m.IsGenericMethodDefinition != method.IsGenericMethod) continue;
                    if (method.IsGenericMethod)
                    {
                        if (m.GetGenericArguments().Length != method.TypeArguments.Length) continue;
                        try { real = m.MakeGenericMethod(method.TypeArguments.Select(Map).ToArray()); } catch (ArgumentException) { continue; }
                    }
                    if (real.GetParameters().Select(p => p.ParameterType).SequenceEqual(wanted)) found ??= real;
                }
        return _outside[method] = found ?? throw new Cant($"the build doesn't know {method.ContainingType.Name}.{Plain(method)}");
    }

    private object? Created(IObjectCreationOperation made, Frame f)
    {
        var args = Arguments(made.Arguments, made.Constructor, f);
        var type = (INamedTypeSymbol)made.Type!;
        object value;
        if (IsWritten(type)) value = made.Constructor!.IsImplicitlyDeclared && type.IsValueType && args.Length == 0 ? Default(type)! : New(type, made.Constructor, args);
        else if (type.Name == "Shrinks") return null;
        else if (args.Length == 0 && type.IsValueType) value = Activator.CreateInstance(Map(type))!;
        else value = Outside(made.Constructor!, null, args, made.Syntax)!;
        if (made.Initializer is not null) Fill(made.Initializer, value, f);
        return value;
    }

    private void Fill(IObjectOrCollectionInitializerOperation with, object value, Frame f)
    {
        var before = f.Building;
        f.Building = value;
        try
        {
            foreach (var init in with.Initializers)
                if (init is IMemberInitializerOperation m) Fill(m.Initializer, Eval(m.InitializedMember, f) ?? throw new Cant("it fills in null"), f);
                else Eval(init, f);
        }
        finally { f.Building = before; }
    }

    /// <summary>A function as a value: a real delegate, so that .NET's own methods can call it, that comes back here to run.</summary>
    private Delegate Function(IDelegateCreationOperation d, Frame f)
    {
        var type = Map(d.Type!);
        Func<object?[], object?> run;
        switch (d.Target)
        {
            case IAnonymousFunctionOperation lambda:
                run = Runner(lambda, f);
                break;
            case IMethodReferenceOperation reference:
                var self = reference.Instance is null ? null : Eval(reference.Instance, f);
                var method = reference.Method;
                var home = f;
                run = method.MethodKind == MethodKind.LocalFunction
                    ? args =>
                    {
                        var inner = home.Closed();
                        for (var i = 0; i < args.Length; i++) inner.Locals[method.Parameters[i]] = new() { Value = args[i] };
                        return Finish(inner, ((ILocalFunctionOperation)Body(method)!).Body!, method);
                    }
                    : args => Invoke(method, self, args, reference.Syntax);
                break;
            default: throw new Cant("it makes a function the build can't read");
        }
        var invoke = type.GetMethod("Invoke")!;
        var ps = invoke.GetParameters().Select(p => p.ParameterType.IsByRef ? throw new Cant("a function takes something by reference") : Expression.Parameter(p.ParameterType)).ToArray();
        var call = Expression.Invoke(Expression.Constant(run), Expression.NewArrayInit(typeof(object), ps.Select(p => Expression.Convert(p, typeof(object)))));
        return Expression.Lambda(type, invoke.ReturnType == typeof(void) ? call : Expression.Convert(call, invoke.ReturnType), ps).Compile();
    }

    private Func<object?[], object?> Runner(IAnonymousFunctionOperation lambda, Frame f)
    {
        if (lambda.Symbol.IsAsync) throw new Cant("it's async");
        var home = f.Closed();
        return args =>
        {
            Step();
            var inner = home.Closed();
            for (var i = 0; i < args.Length; i++) inner.Locals[lambda.Symbol.Parameters[i]] = new() { Value = args[i] };
            Do(lambda.Body, inner);
            return inner.Result;
        };
    }

    /// <summary>A rule: the lambda inside Ensures, ready to be asked about a result.</summary>
    public Func<object?, object?> Rule(IOperation given, Func<IOperation, object?> eval) =>
        eval(given) is Delegate d ? result => Guarded(() => d.DynamicInvoke(d.Method.GetParameters().Length > 1 || d.GetType().GetMethod("Invoke")!.GetParameters().Length == 1 ? [result] : []), given.Syntax) : throw new Cant("a rule isn't a lambda");
}
