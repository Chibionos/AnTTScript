# C#

`Uphold` holds the promises. They're plain calls, written as the first lines of a method. Like `Debug.Assert`, they're gone from a Release build.

```csharp
using Uphold;
using static Uphold.Promise;

public static int[] Split(int cents, int people)
{
    Requires(cents >= 0 && people > 0);
    Ensures((int[] result) => result.Sum() == cents, "adds up");
    Ensures((int[] result) => result.Max() - result.Min() <= 1, "fair");
    ...
}
```

A rule runs when the method is done. It sees each argument **as it is then**, and `Before(x)` gives a parameter, or `this`, as it was at the call. Name the result's type in the lambda. An iterator's result arrives read to the end, and an async method's arrives awaited. A method that returns nothing takes `Ensures(() => ...)`.

| Promise | Says |
| --- | --- |
| `Requires(rule)` | What every caller makes true. A method that calls this one has to make it true as well |
| `Ensures((T result) => rule, "name")` | What the method delivers |
| `Throws<TException>(when: rule)` | An exception it may let out, and only when this holds at the call. List every kind |
| `Total()` | It finishes and throws nothing |
| `Changes(rows)` | An argument it changes on purpose |
| `Touches(Effect.Clock)` | The only outside things it uses: `Files`, `Network`, `Processes`, `Environment`, `Clock`, `Chance`. `Effect.None` is none |
| `Calls(log => rule, "name")` | The calls it makes through its arguments. Each has `Name` and `Args` |
| `Cancelled(log => rule, "name")` | The calls it still makes once its `CancellationToken` is cancelled |
| `[Keeps] private bool Name => rule;` in a type | What every value keeps, from creation on and after each public method |
| `[Lawful(Shows = [nameof(X)])]` on a type | `Equals`, `GetHashCode`, `==`, `<` and `CompareTo` obey their laws, and equal values show the same `X` |
| `[Law] static bool Name(...)` | It returns true for all arguments of its types |
| `Shrinks left = default;` and `left.To(n);` in a loop | A whole number that shrinks on each turn |
| `Debug.Assert(rule)` in the body | True whenever the code gets here |
| `Assume("why", rule)` | Taken as true, and listed in each report |
| `Todo("what")` | Not written yet, and never a pass |

Already owed by a method with a promise, with nothing written: no slip such as a `NullReferenceException` or an `IndexOutOfRangeException` (one that the code throws itself is fine), no null where the type says never, no changed argument unless it says so, an `IEnumerable` is read once, and it finishes.

In a struct, a lambda can't read `this`. Write a law about it.

For code you don't want to touch, write the promises in a class of your own. A rule gets the arguments, then the result:

```csharp
using Uphold;
using static Uphold.AboutCode;

internal static class DatePromises
{
    [Promises]
    private static void Parse() => About((string text) => Dates.Parse(text))
        .Throws<FormatException>()
        .Ensures((text, result) => result.Hour == 0, "whole days");

    [Promises]
    private static void Spans() => AboutEvery<Span>()
        .Keeps(s => s.Start <= s.End, "forwards")
        .Lawful();

    private static readonly string[] Odd = ["", " ", "2024-02-30", "２０２４-01-01"];

    [Law]
    private static bool ComesBack([GivenFrom(nameof(Odd))] string text) =>
        !Dates.TryParse(text, out var day) || Dates.Parse(day.ToString()) == day;
}
```

`About` takes up to five arguments, and also has `.Requires`, `.Throws<T>(rule)`, `.Total()`, `.Changes("name")`, `.Touches(...)` and `.Calls(...)`. Without `.Throws` or `.Total`, an exception that the code chose to throw is fine. A law lets none out, so catch what's allowed.

Values come from the types, and from the numbers and words in the code. `[Given("a", "b")]` on a parameter, of a law or of the lambda in `About`, tries exactly those, and `[GivenFrom(nameof(X))]` tries what a static member holds, for values that C# won't take in an attribute. Use them for text in a format, since random text rarely fits one. A type with `ReadOnlySpan<char>` needs a law that takes a string.

A case never runs code that can reach files, the network or another program. That's reported as not checked, so promise something about its plain parts, or pass a stand-in. An `HttpClient` made with a handler of your own counts as a stand-in.

The build judges what it can by itself, and shows the case that breaks a rule as error `UPH001`. What it leaves to the tests is marked `UPH100`. In the test project:

```csharp
public static IEnumerable<object[]> All => Promised.In(typeof(Bill)).Select(p => new object[] { p });

[Theory, MemberData(nameof(All))]
public void Kept(Promised promised) => promised.Holds();
```

```sh
uphold check Shop.dll                  # a Debug build. Tries small cases, then a sample of larger ones
uphold check Shop.dll --only Split     # only what has this in its name
uphold strength Shop.dll --only Split  # changes the code a little at a time, to see what the promises notice
```
