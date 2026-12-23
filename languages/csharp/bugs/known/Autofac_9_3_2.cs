using Autofac;
using Uphold;

internal static class Autofac_9_3_2
{
    public interface IRead<T>;
    public interface IWrite<T>;
    public class Both<T> : IRead<T>, IWrite<T>;
    public class Reader<T> : IRead<T>;
    public class Writer<T> : IWrite<T>;

    /// <summary>37: the last registration wins, whatever was asked for first.</summary>
    [Law]
    private static bool TheLastRegistrationWins(bool readFirst)
    {
        var made = new ContainerBuilder();
        made.RegisterGeneric(typeof(Both<>)).As(typeof(IRead<>)).As(typeof(IWrite<>));
        made.RegisterGeneric(typeof(Reader<>)).As(typeof(IRead<>));
        made.RegisterGeneric(typeof(Writer<>)).As(typeof(IWrite<>));
        using var all = made.Build();
        if (readFirst) all.Resolve<IRead<int>>(); else all.Resolve<IWrite<int>>();
        return all.Resolve<IRead<int>>() is Reader<int> && all.Resolve<IWrite<int>>() is Writer<int>;
    }
}
