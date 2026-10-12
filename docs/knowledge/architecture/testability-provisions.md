---
type: Architecture
title: Testability Provisions
description: What every architecture concept in this project must state so its parts stay controllable and observable.
tags: [architecture, testability]
status: draft
generated: { by: oh-my-pi/openai-codex-gpt-6.1-sol, at: 2026-10-12T00:00:00Z }
sources:
  - id: design-review
    resource: ../../../.omp/skills/design-review/SKILL.md
    title: Testability review requirements
  - id: validator
    resource: ../../../scripts/okf-validate.ts
    title: Architecture heading-presence check
---

# Rule

Every architecture concept added to this bundle MUST carry a `## Testability`
section answering all four questions below. An unobservable design is a
requirement defect, not a review nit.

1. **Controllable input** — how tests provide relevant inputs and establish initial state without reaching into private state.
2. **Observable output** — what a caller or test can inspect to decide the outcome: a return value, response body/status, persisted state, or other externally meaningful result.
3. **Reset** — how a test restores known state and whether that reset is practical at the test's scope.
4. **Seams** — where external dependencies are controlled or substituted, when the concept has them (for example, ROM input, a clock, or a database). Do not require irrelevant seams or substitute a fake for a dependency whose real behavior is under test.

# Testability

This concept is itself a rule about other concepts, so its own provisions are
that the rule is partly checkable: the validator requires a `Testability`
heading at levels 1–3 on every `Architecture` concept. It cannot verify that
the four questions are answered or that the stated seams work. Review the
answers against implementation, then exercise the relevant behavior.

Review warning signs:

* Hidden flags instead of explicit states.
* Aliases and implicit conversions between units.
* A component that can only be exercised through the running HTTP server when a direct call would do.
* Parse, validate, transition, compute, and output fused into one function with no seam between them.

# Required defaults

Named constants and types over literals; explicit state over a boolean pair;
deterministic behaviour where the domain allows it, and an injected clock where
time is an actual input. These are design defaults, not a claim that every
component needs a clock seam.
