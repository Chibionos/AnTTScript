// About: promises from outside, for code that you don't want to touch.
using System.Text.RegularExpressions;
using Uphold;
using static Uphold.AboutCode;

public static class Slugs
{
    public static string Slug(string title) => Regex.Replace(title.ToLowerInvariant(), "[^a-z0-9]+", "-").Trim('-');
}

internal static class SlugPromises
{
    [Promises]
    private static void Slug() => About((string title) => Slugs.Slug(title))
        .Total()
        .Ensures((title, result) => Regex.IsMatch(result, "^[a-z0-9-]*$"), "safe in a link")
        .Ensures((title, result) => !result.StartsWith('-') && !result.EndsWith('-'), "tidy");
}
