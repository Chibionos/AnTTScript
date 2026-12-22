---
name: promises
description: Write promises (requires, ensures, laws and what a type keeps) beside existing code, check them, and fix the code when one breaks. Use when asked to add or check promises, contracts or invariants, to verify a function, or before calling generated code finished.
---

# Promises

A promise says what code is for, in the code's own language. A checker then tries to break it. Read the page for the language you're in first: [Python](languages/python.md) or [C#](languages/csharp.md).

## Write

1. Work out what the function is **for** from its name, its docs, its callers, and any page that lists known limits. Don't read the promise off the body. A promise that repeats the body passes whatever the body does.
2. Say what every caller has to make true, and nothing more. Each `requires` is a case nobody checks.
3. Look for these, in this order:
   - **Comes back.** What goes out comes back the same: parse and print, encode and decode, add and remove.
   - **Nothing lost, nothing made up.** Same items, same total, same order.
   - **In range.** An index points at something, an end is after its start.
   - **Agrees with a simpler way.** A slow, plain version gives the same answer.
   - **Twice is the same as once.** Tidying tidy text changes nothing.
   - **Edges.** Empty, one, equal, the last one, the documented default.
   - **Refuses.** What isn't allowed raises the documented error, and nothing else does.
4. Take each example in the docs as a hint for a rule about all inputs, not as a rule about one.
5. Give each rule a name that reads well in a failure: `adds_up`, `nothing_lost`. One fault, one rule: a rule that says two things hides the second fault behind the first.
6. Go through the public functions. A promise about a private helper or a cached field breaks when someone tidies up inside.
7. For anything with a format, write a law and list 10 to 40 inputs, odd ones included. Random text rarely gets past the first check.

## Check, and decide

Run the checker. For each break, look at the case it gives and decide which is wrong:

- **The code.** Keep the promise and fix the code.
- **The promise.** It asked for something nobody said. Correct it, and say why.
- **The case.** No caller may send this. Say so with `requires`, if the docs or the types back that up.

Never weaken a promise only to get a pass. Never use `assume` to silence a break: it's for facts about the world outside, and every report lists it.

Then measure. If small changes to the code go unnoticed, the promise is weak. Add the rule that would notice, or say what stays open.

## Report

Use the checker's own words, and never a stronger one:

| Word | Means |
| --- | --- |
| proved | A solver found no input that breaks it, given what the report lists as taken for true |
| checked | No case we tried breaks it |
| not checked | It couldn't be tried. This is never a pass |
| taken as true | Nobody checked it |
