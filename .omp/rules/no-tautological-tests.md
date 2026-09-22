---
description: A test must be able to fail for a reason that matters. Banning the shapes that cannot.
globs: ["crates/**/*.rs", "src/**/*.ts", "src/**/*.tsx"]
---

# Tautological tests

A test that restates a constant, mirrors the implementation's branches, or
asserts a value it computed the same way the code does passes by construction.
It adds noise to every later change and defends nothing.

## Banned shapes

- **Restating a literal.** `assert_eq!(CHECKPOINTS, [0, 90, 180, 270]);` is a
  second copy of the constant, not a test. Assert a property the constant must
  satisfy — evenly spaced, monotonic, in range — or delete the test.
- **Mirroring the implementation.** A test whose expected value is computed by
  calling the code under test is a tautology with extra steps.
- **Asserting the wiring.** A test that checks a field was copied, a default was
  applied, a mock was called, or a function was forwarded asserts the shape of
  the code, not what a consumer observes.
- **Bare not-throw.** `assert!(result.is_ok())` with no assertion about the
  value is a smoke test pretending to be a unit test.
- **Padding by parameter.** The same path exercised with five different inputs
  where all five produce the same branch adds nothing over one.

## What earns a permanent test

Observable behavior, boundaries and their closure, invariants, state
transitions, precedence between rules, and real error paths. Each must be able
to fail when a plausible bug is introduced.

## Enforcement

At review by `.omp/agents/domain-reviewer.md` and the `reviewer` agent, whose
remit includes asking of every new test: *what plausible bug would make this
fail?* A test with no answer is deleted rather than kept. This is also a row in
`docs/knowledge/workflow/definition-of-done.md` for the feature class.
