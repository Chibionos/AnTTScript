# What the languages share

Every language version uses the same words, the same four results and the same report. How it looks for a break is its own business.

## The words

| Promise | Says | Rattle | TypeScript | Python | C# |
| --- | --- | --- | --- | --- | --- |
| requires | What every caller makes true | `requires { … }` | `requires(…)` | `@requires(…)` | `Requires(…)` |
| ensures | What it delivers, one name for each rule | `ensures name { … }` | `ensures({ name: … })` | `@ensures(name=…)` | `Ensures(…, "name")` |
| before and after | What a changed argument was, and is | `x.old`, `x.new` | `ghost`, `reveal` | the argument, `after.x` | `Before(x)`, the argument |
| changes | Which arguments it changes on purpose | `&mut` | checked against `lend` | `@changes("x")` | `Changes(x)` |
| raises | Which errors come out, and when | `panics_only_if` | `throwsOnlyIf` | `@raises(E, when=…)` | `Throws<E>(when: …)` |
| total | It finishes and fails for nobody | `#[total]` | `total()` | `@total` | `Total()` |
| shrinks | A number that ends the loop | loop measure | `decreases` | `decreases(n)` | `left.To(n)` |
| halfway | True whenever the code gets here | `prove!` | `claim` | `assert` | `Debug.Assert` |
| keeps | What every value of a type keeps | `ghost` field | `keeps<T>` | `@keeps(…)` | `[Keeps]` |
| lawful | Equality, hash and order make sense | trait laws | `equality`, `order` | `@lawful()` | `[Lawful]` |
| law | True for all arguments, over several functions | lemma | `law` | `@law` | `[Law]` |
| touches | The outside things it uses | IO clauses, `#[unconfined]` | `effects` | `@touches(…)` | `Touches(…)` |
| calls | The calls it makes through its arguments | `always io` | `calls` | `@calls(…)` | `Calls(…)` |
| cancelled | What it does once nobody waits | `canceled` | `canceled` | `@cancelled(…)` | `Cancelled(…)` |
| assume | Taken as true, and always listed | axiom | `assume` | `@assume("why", …)` | `Assume("why", …)` |
| to do | Not written yet, and never a pass | hole, `?` | `todo` | `todo` | `Todo("…")` |

A language may leave a word out when it has nothing to say there, as Rust would with `changes`. It may not reuse a word for something else.

## The results

| Result | Means |
| --- | --- |
| proved | A solver or proof checker found no input that breaks it. The report names what that rests on |
| checked | No case that was tried breaks it. The report says how many, and whether that's every small one or a sample |
| not checked | It couldn't be tried, with the reason. **Never a pass**, and it has its own exit code |
| broken | A case that breaks it, written so you can paste it |

Exit codes: 0 when all was kept, 1 when something broke, 2 when something wasn't checked.

This is the part most tools get wrong. JVerify, for one, [skips instance methods without a word](https://strata-org.github.io/jverify/supported_java_features.html), and in one study [22.7% of verified Java contracts promised nothing about the result](https://arxiv.org/abs/2604.00280). So each version also has to measure **strength**: change the code a little and see if a promise notices.

## The report

[SARIF 2.1.0](https://docs.oasis-open.org/sarif/sarif/v2.1.0/sarif-v2.1.0.html), which GitHub shows on a pull request without a tool of ours. `ruleId` is the name of the rule. `properties` adds `basis` (one of the results above), `cases`, `every`, `given` and `assumed`.

## The rest

- [The skill](skill/SKILL.md) teaches an agent to write promises, with one short page for each language.
- [The scoring rule](scoring.md) is the same for every language, so the numbers compare.
- The [examples](../python/examples) are the test for a new language. Each has a broken twin, and a new version has to refuse all of them. They are ordinary bugs: a split bill that loses a cent, defaults that change for everyone, a list that repeats.

## Why there's no shared engine

It would be the obvious thing to build, and we don't think it's worth it.

- **The search isn't where the value is.** Given the same promises, Hypothesis found [exactly the breaks our own search found](../python/bugs/README.md#what-other-tools-did) in Python, 104 of 104, and FsCheck [428 of 430](../csharp/bugs/README.md#what-other-tools-did) in C#. Every language here has a tested tool like it.
- **A shared prover needs a translation from each language**, and a mistake there proves the wrong thing. Verus, Gobra, OpenJML and CrossHair have spent years on theirs.
- **It has to feel native.** A decorator in Python, an attribute in Rust, an analyzer in C#. Shared code would pull all of them towards the plainest one.
