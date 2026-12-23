# Rattle's promises in the languages you already use

[Rattle](../README.md) proves that a program does what it says. It also asks you to write the program in Rattle. This folder keeps your language and brings over what it can.

**Python and C# work today.** AI agents that weren't told about any bug wrote promises for eight popular packages in each language:

| | Real bugs caught, of 40 | Same bugs, by the strictest type checkers and linters | Promises that were wrong or out of date | A broken promise shows in |
| --- | --- | --- | --- | --- |
| [Python](python/README.md) | [17](python/bugs/README.md) | 2 | 9 of 397 | pytest, mypy |
| [C#](csharp/README.md) | [20](csharp/bugs/README.md) | 2 | 4 of 1,253 | the build, tests |

> [!NOTE]
> An independent project, not made or endorsed by Anthropic. Early, and not published to any registry. It has the same Apache 2.0 licence as the rest of this fork.

## What Rattle does

| | In Rattle | Does it carry over? |
| --- | --- | --- |
| 1 | **Promises beside the code.** Each function says what it needs and what it delivers | Yes, to any language |
| 2 | **Every input, not samples.** A proof covers all cases | Partly. Cases can be tried anywhere. Proofs reach plain functions, and more where a mature prover exists |
| 3 | **Ownership.** Only one part can change a value at a time, so a proof can look at one function alone | Only to Rust, which has it. Elsewhere a check can notice an argument that changed |
| 4 | **Little to trust.** A small program checks each proof, down to the machine code | No. You trust the language's own compiler, and the solver if there is one |

The first one turned out to be worth the most. [What the languages share](shared/promises.md) is those promises, honest results, one report, an agent skill and one way to score.

## Language by language

"In the build" means that a broken promise can stop the ordinary build, without a fork of the compiler.

| | Build on | You gain | You miss, compared with Rattle | In the build |
| --- | --- | --- | --- | --- |
| **Python** | [`uphold`](python/README.md), with [CrossHair](https://github.com/pschanely/CrossHair) for proofs | Promises as decorators, tried on small cases, in your tests and type checker | Ownership, proofs for most real code, anything about C extensions | Yes, in [mypy](https://mypy.readthedocs.io/en/stable/extending_mypy.html) and pytest. mypy calls its plugin interface experimental. pyright, ty and Pyrefly take no plugins |
| **Rust** | [Verus](https://github.com/verus-lang/verus) for full contracts, [Kani](https://github.com/model-checking/kani) for quick bounded checks | The closest to Rattle: ownership is there already, and AWS uses Verus for its access decisions | Async and ordinary web code. The proof stops at the source | No. They are commands of their own, tied to one compiler version. A macro runs in every build, and sees only syntax |
| **Go** | [Gobra](https://github.com/viperproject/gobra) for the core logic, the built-in fuzzer for the rest | Proofs with the code left as it is, data races included | Cheap ownership. Gobra needed [about 3.6 lines of notes for each line](https://arxiv.org/pdf/2612.07538) of a real router | No. `go vet -vettool` is a command of its own |
| **Java** | [JVerify](https://github.com/strata-org/jverify) once it reads more, [OpenJML](https://www.openjml.org) until then | Contracts as plain Java calls | JVerify reads only static methods on integers and booleans so far. OpenJML keeps contracts in comments, and is GPL | Yes, as a [`javac` plugin](https://docs.oracle.com/en/java/javase/21/docs/api/jdk.compiler/com/sun/source/util/Plugin.html), through a supported interface |
| **C#** | [`uphold`](csharp/README.md) | Promises as plain calls, tried on small cases by the build itself, then by your tests. .NET lost its contracts when Code Contracts was dropped | Ownership, and proofs. [CsVerify](https://github.com/ashalkhakov/CsVerify) could bring them, but it's a month old, has one author, and we haven't tried it | Yes, as a [Roslyn analyzer](https://learn.microsoft.com/en-us/dotnet/fundamentals/code-analysis/overview). 13 of 17 broken examples stop an ordinary `dotnet build` |
| **TypeScript** | [AnTTScript](../anttscript/README.md) | Promises about screens as well as functions | The same as Python | Not in `tsc`, which takes no checks from outside. A command beside it |

We read these tools' own pages on December 22, 2026, and ran only the ones for Python, and `uphold` for C#.

## Why not build it into the compiler?

Plug in, don't fork. A plug-in already gives the error on the right line, in the build people run. A fork adds only new syntax and new type rules, and then has to follow every release. Verus started on [a fork of rustc](https://www.andrew.cmu.edu/user/chanheec/verus-ghost.pdf), and now pins an ordinary release. OpenJML is a changed OpenJDK, and its releases are still built on version 21.

Trying cases runs your code, and a prover can take minutes. So let the build show quick results, and leave the slow ones to CI.

## What comes next

**Rust**, where there's little to build: the skill, the report and the scoring around Kani and Verus. Java waits for JVerify. Go waits for someone with code worth 3.6 lines of notes a line.

For C#, a prover. The first thing to test is whether CsVerify's proofs hold up against seeded mistakes.
