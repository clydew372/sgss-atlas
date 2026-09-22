---
type: Model
title: Version Endpoint
description: The decision table and obligations behind the service identity endpoint, used as the Phase 0 end-to-end dry run.
tags: [model, decision-table, dry-run]
status: draft
generated: { by: oh-my-pi/deepseek-v4.1-flash, at: 2026-09-22T00:00:00Z }
sources:
  - id: requirement
    resource: /requirements/r01-version-endpoint.md
    title: R-01 Service identity endpoint
---

# Model

The endpoint reports which build answered the request. The interesting part is
not the happy path but the boundary: what a build reports when it has no git
metadata, which happens for a tarball build, a container build without the
repository, or a shallow clone.

A decision table, because the behaviour is rule-heavy and the rules are easy to
get subtly wrong.

| Build-time git commit | Expected `commit` value | Rule |
| --- | --- | --- |
| 40 lowercase hex characters | that value, unchanged | Accepted |
| Unset | `"unknown"` | Absent metadata is reported, never guessed |
| Empty string | `"unknown"` | Empty is absent, not a value |
| 39 or 41 characters | `"unknown"` | Length is part of the format |
| 40 characters, mixed case | `"unknown"` | Case is part of the format |
| 40 characters, non-hex | `"unknown"` | Alphabet is part of the format |

The last four rows are the boundary and off-point cases. The first row is the
interior point. `"unknown"` is the closure: the whole complement of the accepted
domain maps to one value, so there is no input without a defined answer.

# Obligations

Derived from the table, and reviewed for gaps before implementation:

* **C1** — every statement in the commit-decoding function is executed.
* **C2** — both branches of the accept/reject decision are taken.
* **Boundary** — the on-point values (39, 40, 41 characters) and the interior
  point are each exercised.
* **Domain closure** — the rejected set maps to exactly one output, asserted by
  checking two different rejected inputs produce the same value.
* **Sensitization** — each row's expected value differs from at least one other
  row's, so a constant-returning implementation fails at least one row.
* **Interface** — the JSON key set is asserted exactly, so adding a field is a
  deliberate change rather than an accident.

# Model review

Checked before implementation for unreachable states (none: every input lands in
accept or reject), contradictory rules (none: the rows are disjoint), and
interface range mismatch (the producer emits either the accepted value or the
sentinel, and the consumer accepts both).

# Testability

The function under test is pure: a build-time string in, a string out. It is
exercised directly in a unit test for the table, and through the HTTP surface
once for the wiring. The seam is the build-time value itself, injected rather
than read from the environment at request time, so the test does not depend on
how the binary was built.
