// Law: true for all arguments. Here, what goes out comes back the same.
using System.Net;
using Uphold;

public static class Query
{
    public static string Write(Dictionary<string, string> fields) =>
        string.Join("&", fields.Select(f => $"{WebUtility.UrlEncode(f.Key)}={WebUtility.UrlEncode(f.Value)}"));

    public static Dictionary<string, string> Read(string text) =>
        text.Split('&', StringSplitOptions.RemoveEmptyEntries)
            .Select(pair => pair.Split('=', 2))
            .ToDictionary(pair => WebUtility.UrlDecode(pair[0]), pair => WebUtility.UrlDecode(pair[1]));

    [Law]
    private static bool ComesBack(Dictionary<string, string> fields) =>
        Read(Write(fields)).OrderBy(f => f.Key, StringComparer.Ordinal).SequenceEqual(fields.OrderBy(f => f.Key, StringComparer.Ordinal));
}
