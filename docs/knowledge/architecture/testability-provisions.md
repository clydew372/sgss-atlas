---
type: Architecture
title: Testability Provisions
description: What every architecture concept in this project must state so its parts stay controllable and observable.
tags: [architecture, testability]
status: draft
generated: { by: oh-my-pi/deepseek-v4.1-flash, at: 2026-09-22T00:00:00Z }
---

# Rule

Every architecture concept added to this bundle MUST carry a `## Testability`
section answering all four questions below. An unobservable design is a
requirement defect, not a review nit.

1. **Controllable input** — how a test supplies the input without reaching into
   private state, and what the initial state is.
2. **Observable output** — what a caller or a test can read to decide the
   outcome: return value, response body, status code, row state, emitted log.
3. **Reset** — how a test returns the component to a known state, and whether
   that is cheap enough to do per test.
4. **Seams** — where the ROM image, the clock, and the database are substituted,
   so a test does not need the real artifact.

# Testability

This concept is itself a rule about other concepts, so its own provisions are
that the rule is checkable: the validator requires a `## Testability` section on
every `Architecture` concept, which makes the omission a validation failure
rather than a matter of memory.

# Banned shapes

* Hidden flags instead of explicit states.
* Aliases and implicit conversions between units.
* A component that can only be exercised through the running HTTP server when a
  direct call would do.
* Parse, validate, transition, compute, and output fused into one function with
  no seam between them.

# Required defaults

Named constants and types over literals; explicit state over a boolean pair;
deterministic behaviour where the domain allows it, and an injected clock where
it does not.
