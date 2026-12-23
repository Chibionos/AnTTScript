# Uphold for C#

Write down what a C# method is for, beside the method. A broken promise stops the build, with the call that breaks it.

```csharp
using static Uphold.Promise;

public static int[] Split(int cents, int people)
{
    Requires(cents >= 0 && people > 0);
    Ensures((int[] result) => result.Sum() == cents, "adds up");
    Ensures((int[] result) => result.Max() - result.Min() <= 1, "fair");

    return Enumerable.Repeat(cents / people, people).ToArray();
}
```

```text
$ dotnet build
SplitBill.cs(9,9): error UPH001: Bill.Split breaks "adds up": it returned [0, 0], given Split(1, 2)
```

Promises are plain calls. Like `Debug.Assert`, they're gone from a Release build, so your code runs as fast as before. It needs .NET 8 or later. It isn't on NuGet, so build the packages into a folder of your own:

```sh
git clone --filter=blob:none --sparse https://github.com/Chibionos/AnTTScript
cd AnTTScript && git sparse-checkout set languages && cd languages/csharp
for p in Uphold Uphold.Testing Uphold.Tool; do dotnet pack src/$p -c Release -o ~/uphold; done
dotnet nuget add source ~/uphold --name uphold
dotnet tool install --global Uphold.Tool     # the uphold command
```

Then run `dotnet add package Uphold` in your project, and `dotnet add package Uphold.Testing` in its tests.

**Does it work?** Promises written by agents that weren't told about any bug caught [20 of 40 real bugs](bugs/README.md) in packages like CsvHelper, YamlDotNet and FluentValidation. 4 of their 1,253 promises were wrong or out of date.

## In the build

The package brings a Roslyn analyzer. It tries small cases while the compiler runs, and in an editor that shows Roslyn analyzers. We've run it in the build, and not yet in an editor. It reads your source and never runs your program, so it can't touch a file or the network.

| Code | Means | |
| --- | --- | --- |
| `UPH001` | A case breaks a promise | Error |
| `UPH002` | It uses something outside that `Touches` doesn't list | Error |
| `UPH003` | A promise that isn't at the top of its method, so it would do nothing | Warning |
| `UPH004` | A rule reads an argument that the method changes. Use `Before(x)`, or say what you mean | Warning |
| `UPH005` | A `Todo` | Warning |
| `UPH100` | Left to the tests, and why | Shown in the editor |

It understands ordinary code over numbers, text, lists and your own types, and gives up on what it doesn't know rather than guess. It stopped the build for 13 of our 17 [broken examples](examples/Broken). The tests catch the other 4.

A Release build has the same errors, as the compiler reads the same source.

## In the tests

The tests run the compiled code. They reach async code, stand-ins for your interfaces, and larger cases.

```csharp
public static IEnumerable<object[]> All => Promised.In(typeof(Bill)).Select(p => new object[] { p });

[Theory, MemberData(nameof(All))]
public void Kept(Promised promised) => promised.Holds();
```

| Where | How |
| --- | --- |
| xUnit | As above. In another framework, call `Holds()` on each. It throws with the case that breaks it |
| The command line | `uphold check bin/Debug/net8.0/Shop.dll` |
| GitHub, and anything that reads SARIF | The same with `--sarif report.sarif` |

## What you can promise

[The skill's page](../shared/skill/languages/csharp.md) has every promise on one screen, for you or your agent. [Each example](examples/Kept) shows one of them, and [its twin](examples/Broken) has the bug it catches.

Code you don't want to touch gets its promises from a class of its own, with `About(...)` and `[Law]`. That's how the 40 bugs were scored.

## What the words mean

| It says | True | Not claimed |
| --- | --- | --- |
| `checked ... every small one` | Every combination of a list of small values for each type, and up to 500 larger ones | Other inputs |
| `checked ... a sample` | The first 5,000 combinations, and up to 500 larger ones | The rest |
| `NOT CHECKED` | It couldn't be tried, and why. A Release build always says this | A pass |

Nothing in this version says `proved`. That takes a prover, and the one for C#, CsVerify, is a month old. We haven't tried it.

`uphold strength` changes the code a little at a time and shows which changes no promise notices. It builds the project again for each change, so on a large one use `--only`.

## Watch out

- **The tests and `uphold check` run your code**, on odd input. .NET has no sandbox, so they first follow every call and refuse a method that can reach files, the network or another program. Reflection and native code can get around that, so don't point them at code you don't trust.
- **A weak promise passes weak code.** Measure it with `strength`.
- **Test a Debug build.** The promises aren't in a Release one, and the tool says so.
- In a struct, a lambda can't read `this`. Write a law about it.
- Already using FsCheck or CsCheck? Keep it. FsCheck finds the same breaks from the same promises. This adds the words, the build error, the honest results and the report.

## Working on it

```sh
dotnet build Uphold.slnx && dotnet test tests
```

A new promise needs an example, its broken twin, and a test. Never let something that wasn't tried read as a pass.
