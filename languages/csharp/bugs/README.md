# Do promises find real bugs in C#?

On 40 fixes from eight popular NuGet packages, AI agents that weren't told about them wrote promises that **caught 20**. The strictest C# analyzers pointed at 2. The rules were [written down and pushed first](../../shared/scoring.md#the-same-rule-for-c), and the checker was frozen while it ran.

| Of the 40 fixes | |
| --- | --- |
| Caught, without knowing the bug | **20** |
| Found by a promise written after reading the fix | 10 |
| Missed: a race, code for a hardware key, and a crash in programs compiled ahead of time | 3 |
| Fixed already in the release before | 1 |
| No fault a user sees: three tidy-ups and three that are about speed | 6 |

So 33 were real faults in released code, and 20 of them were caught blind. All of it ran on the packages as published.

## False alarms

The agents wrote 1,253 promises. 194 broke on the release that has the fix. Other agents, told to doubt the promises, ran each case without our tool:

| Of the 194 | |
| --- | --- |
| The promise was wrong | 3 |
| It leaned on behavior that was changed on purpose | 1 |
| People could differ | 26 |
| Looks like a real bug that is still there | 164, from 124 causes |

Nobody who maintains these packages has confirmed any of the 164, and 76 of them are small. They aren't listed here, because the maintainers should hear first.

## What other tools did

| Tool | On the same releases |
| --- | --- |
| .NET's own analyzers with every rule on, Roslynator, Meziantou and SonarAnalyzer | Pointed at 2 of the 40 (18 and 22), among 500 to 17,000 reports for each release. 18 is one that the promises missed, so keep them on |
| FsCheck, given the same promises | 428 of the same 430 breaks, before and after the fixes together. The other two are one promise about code that never ends, and it hung there. **So the promises do the work, not our search** |
| CsVerify, a prover | Not tried yet. It's a month old |

Autofac isn't in the first row. We couldn't build it the same way, and its own build already runs StyleCop and SonarAnalyzer.

## What to doubt

- One agent wrote each set, once. Another run would find other things.
- The agent saw which members to look at, mixed with others picked at random. A team would have to choose.
- The build can't judge a package, so none of this measures `UPH001`. The examples and the tests do.
- The score showed faults in the checker itself. The worst: it refused to run 64 promises on Microsoft.OpenApi 3.11.1, because the code asks for the current folder. That's how 8 and 9 were first "not checked" on the newer release. After the score we fixed the faults and ran everything again. The same promises broke, and those 64 ran.
- The ten promises in [`known/`](known) were written after that fix, and three of them need it.
- Each catch was checked by building the newer release without that one fix and seeing the promise break. Fix 1 was checked on a build of the release from its source.
- All eight packages work on values, or can be given a stand-in for the network. The rule leaves out packages about files, databases and screens.

## All 40

| | Package | Fix | Releases | | The promise |
| --- | --- | --- | --- | --- | --- |
| 1 | Microsoft.Identity.Client | [Fix per-key refresh-token partitioning and preserve cached sessions](https://github.com/AzureAD/microsoft-authentication-library-for-dotnet/commit/f9eac2038) | 4.93.0 → 4.94.0 | Knowing the bug | A key that wasn't said to split refresh tokens doesn't split them. |
| 2 | Microsoft.Identity.Client | [Fix authorization callback state validation and error-page encoding](https://github.com/AzureAD/microsoft-authentication-library-for-dotnet/commit/2b3161b85) | 4.92.0 → 4.93.0 | Knowing the bug | An answer that doesn't carry our own state is refused, and that goes for an error too. |
| 3 | Microsoft.Identity.Client | [Fix token cache association for dynamic certificate providers](https://github.com/AzureAD/microsoft-authentication-library-for-dotnet/commit/438f351a3) | 4.92.0 → 4.93.0 | Knowing the bug | A token that was tied to one certificate isn't handed out once the app uses another. |
| 4 | Microsoft.Identity.Client | [Fix coherent concurrent reads of externally serialized user caches](https://github.com/AzureAD/microsoft-authentication-library-for-dotnet/commit/d20302da0) | 4.92.0 → 4.93.0 | Missed | Two reads of one cache at the same moment. Nothing here tries that. |
| 5 | Microsoft.Identity.Client | [Fix regional managed identity attestation endpoint selection by Azure cloud](https://github.com/AzureAD/microsoft-authentication-library-for-dotnet/commit/0991b2db5) | 4.91.1 → 4.92.0 | Missed | It needs a hardware key on an Azure machine, so the code never ran. |
| 6 | Microsoft.OpenApi | [fix: improved external ref file loading](https://github.com/microsoft/OpenAPI.NET/commit/a4a4de6ed) | 3.11.0 → 3.11.1 | Knowing the bug | A reference inside another file is read from where that file stands. |
| 7 | Microsoft.OpenApi | [fix(validations): include properties segment in ValidateSchemaPropertyHasValue pointer](https://github.com/microsoft/OpenAPI.NET/commit/4d59cb095) | 3.11.0 → 3.11.1 | **Caught** | An error points at the property it's about. |
| 8 | Microsoft.OpenApi | [fix(reader): reduce reference parsing memory allocations](https://github.com/microsoft/OpenAPI.NET/commit/d14d0a134) | 3.11.0 → 3.11.1 | **Caught** | An error says where it is, whatever stands before it. |
| 9 | Microsoft.OpenApi | [fix(v3): retain full JSON pointer path on OpenAPI 3.0 schema references](https://github.com/microsoft/OpenAPI.NET/commit/d8f20e829) | 3.11.0 → 3.11.1 | **Caught** | A reference to a part of a schema is written as it was read. |
| 10 | Microsoft.OpenApi | [fix(models): preserve specification extensions in OpenApiPaths and OpenApiResponses copy constructors](https://github.com/microsoft/OpenAPI.NET/commit/a68f8bef1) | 3.11.0 → 3.11.1 | **Caught** | A copy holds everything the first one held. |
| 11 | Google.Protobuf | [Fix minor typos](https://github.com/protocolbuffers/protobuf/commit/e4cbc79ab) | 3.28.3 → 3.29.0 | No fault to catch | A variable got a better name. |
| 12 | Google.Protobuf | [Fix delimited inheritance in all languages.](https://github.com/protocolbuffers/protobuf/commit/8beb9705e) | 3.27.5 → 3.28.0 | Fixed before | The release before already had this fix, as a copy of the commit. |
| 13 | Google.Protobuf | [Fix indention formatter for google.protobuf.Any](https://github.com/protocolbuffers/protobuf/commit/91b7cf332) | 3.27.5 → 3.28.0 | **Caught** | Every line of an `Any` is as deep as the brackets around it. |
| 14 | Google.Protobuf | [C#: Fix discovery of oneof declarations in descriptor protos.](https://github.com/protocolbuffers/protobuf/commit/b50ff6096) | 3.27.5 → 3.28.0 | Knowing the bug | A comment above any part of a message can be read from that part. |
| 15 | Google.Protobuf | [[csharp] Fix indentation for MapField with nested Messages](https://github.com/protocolbuffers/protobuf/commit/72e0be103) | 3.26.1 → 3.27.0 | **Caught** | Each value in a map is on a line of its own. |
| 16 | FluentValidation | [fix(CollectionPropertyRule): initialize context for CanExecute](https://github.com/FluentValidation/FluentValidation/commit/aab941955) | 12.1.1 → 12.2.0 | Knowing the bug | A condition on a list is told the path of that list. |
| 17 | FluentValidation | [Fix PropertyChain.IsChildChainOf for sibling chains that share a name prefix](https://github.com/FluentValidation/FluentValidation/commit/ef4933f19) | 12.1.1 → 12.2.0 | **Caught** | A name that only begins the same isn't a child. |
| 18 | FluentValidation | [fix: GetValues crashed at runtime in AOT builds](https://github.com/FluentValidation/FluentValidation/commit/57061a26d) | 12.1.1 → 12.2.0 | Missed | It crashes only in a program compiled ahead of time. We ran none. |
| 19 | FluentValidation | [fix: reject inverted range when comparer returns negative other than -1](https://github.com/FluentValidation/FluentValidation/commit/fa9787a0d) | 12.1.1 → 12.2.0 | **Caught** | A range that's the wrong way round is refused, whatever compares its ends. |
| 20 | FluentValidation | [Fix typo in Japanese translation](https://github.com/FluentValidation/FluentValidation/commit/f5ccb17ae) | 12.0.0 → 12.1.0 | **Caught** | In Japanese too, quotes stand around the value and nothing else. |
| 21 | OpenTelemetry.Api | [[Infra] Fix new code analysis warnings](https://github.com/open-telemetry/opentelemetry-dotnet/commit/2e9fb1db9) | 1.16.0 → 1.17.0 | No fault to catch | A tidy-up after a linter. |
| 22 | OpenTelemetry.Api | [[Api] Fix empty tracestate extraction](https://github.com/open-telemetry/opentelemetry-dotnet/commit/ddaa257e1) | 1.16.0 → 1.17.0 | Knowing the bug | A header with nothing in it says the same as no header. |
| 23 | OpenTelemetry.Api | [[API] Fix LogRecordAttributeList after Clear() call](https://github.com/open-telemetry/opentelemetry-dotnet/commit/5d74aeb51) | 1.15.2 → 1.15.3 | **Caught** | A cleared list is as good as a new one. |
| 24 | OpenTelemetry.Api | [[API] Add propagation fuzz tests and fix findings](https://github.com/open-telemetry/opentelemetry-dotnet/commit/a2b6372e5) | 1.15.2 → 1.15.3 | **Caught** | The baggage header never grows past 8,192 bytes. |
| 25 | OpenTelemetry.Api | [Fix StartSpan to clear Activity.Current when previous activity is stopped](https://github.com/open-telemetry/opentelemetry-dotnet/commit/a065d9f09) | 1.15.0 → 1.15.1 | **Caught** | Starting a span doesn't make it the current one, even when the last one has ended. |
| 26 | CsvHelper | [fix: dispose enumerator in CsvWriter.WriteRecordsAsync](https://github.com/JoshClose/CsvHelper/commit/db2fce56f) | 33.0.1 → 33.1.0 | **Caught** | An async source is closed when its records are written. |
| 27 | CsvHelper | [Fix UseDefaultOnConversionFailure behavior for nullable types when default value is null](https://github.com/JoshClose/CsvHelper/commit/f6683d001) | 33.0.1 → 33.1.0 | **Caught** | The default stands in for a member that can be null. |
| 28 | CsvHelper | [Fixed issue with writing where an IEnumerable was getting projected twice.](https://github.com/JoshClose/CsvHelper/commit/ce6c8e6b2) | 32.0.1 → 32.0.2 | **Caught** | Nothing is lost from records that can be read only once. |
| 29 | CsvHelper | [Fixed issue with FastDynamicObject.CopyTo](https://github.com/JoshClose/CsvHelper/commit/78a0ac9af) | 32.0.0 → 32.0.1 | **Caught** | Copying a record copies every field. |
| 30 | CsvHelper | [Fixed issue with `TypeConverter<T>` where `T` is `Nullable` did not work.](https://github.com/JoshClose/CsvHelper/commit/9a7f09346) | 31.0.2 → 31.0.3 | **Caught** | A converter for a type that can be null gets the null. |
| 31 | YamlDotNet | [Fix CVE-2026-142212](https://github.com/aaubry/YamlDotNet/commit/58538f2f1) | 18.1.1 → 18.1.2 | **Caught** | A list that holds itself can be saved. |
| 32 | YamlDotNet | [Fix block scalar chomping for CRLF and newline-only values](https://github.com/aaubry/YamlDotNet/commit/61321668f) | 18.1.0 → 18.1.1 | **Caught** | A text of one line break comes back. |
| 33 | YamlDotNet | [Fix inference of untagged numbers with underscores](https://github.com/aaubry/YamlDotNet/commit/f43b596c1) | 18.1.0 → 18.1.1 | Knowing the bug | An underscore inside a number changes nothing about its value. |
| 34 | YamlDotNet | [Fix InvalidOperationException when serializing a nullable static type](https://github.com/aaubry/YamlDotNet/commit/f5d03fe96) | 18.1.0 → 18.1.1 | Knowing the bug | A value is written the same whether its type is said to allow null or not. |
| 35 | YamlDotNet | [Fix literal scalar type inference](https://github.com/aaubry/YamlDotNet/commit/2fb518db3) | 18.1.0 → 18.1.1 | **Caught** | A text in literal style stays a text, whatever it looks like. |
| 36 | Autofac | [Fix findings from the StyleCop and Sonar updates](https://github.com/autofac/Autofac/commit/70f8a1484) | 9.3.4 → 9.3.5 | No fault to catch | A tidy-up after a linter. |
| 37 | Autofac | [Fix open generic multi-service registrations overriding later defaults](https://github.com/autofac/Autofac/commit/6d74fde11) | 9.3.2 → 9.3.3 | Knowing the bug | The last registration wins, whatever was asked for first. |
| 38 | Autofac | [fix: reduce registration cost from the ServiceKey scan](https://github.com/autofac/Autofac/commit/0f0be5811) | 9.3.1 → 9.3.2 | No fault to catch | Registering got faster. Nothing it returns changed. |
| 39 | Autofac | [Fix per-resolve closure allocation in resolve pipeline](https://github.com/autofac/Autofac/commit/66c7093f1) | 9.3.0 → 9.3.1 | No fault to catch | Resolving got faster. Nothing it returns changed. |
| 40 | Autofac | [Fix #1446: skip event subscriptions in Module when virtual hooks are not overridden](https://github.com/autofac/Autofac/commit/434c93c86) | 9.1.0 → 9.2.0 | No fault to catch | Building got faster. Nothing it returns changed. |

The list is in [`fixes.json`](fixes.json). To run a promise from `known/`, put its file in a library project that refers to `Uphold` and to the package, at the version in the file's name. Then build it and run `uphold check` on what comes out.
