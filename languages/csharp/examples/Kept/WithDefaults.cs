// Nothing to write: a method that says nothing about changing an argument may not change it.
using static Uphold.Promise;

public static class Options
{
    public static Dictionary<string, int> WithDefaults(Dictionary<string, int> user, Dictionary<string, int> defaults)
    {
        Ensures((Dictionary<string, int> result) => user.All(o => result[o.Key] == o.Value), "user wins");

        var all = new Dictionary<string, int>(defaults);
        foreach (var (name, value) in user)
            all[name] = value;
        return all;
    }
}
