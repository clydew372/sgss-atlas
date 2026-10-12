---
type: Workflow
title: Definition of Done
description: Completion evidence by change class; use the project gate and release contract rather than duplicating command lists.
tags: [workflow, done, verification]
status: draft
generated: { by: oh-my-pi/openai-codex-gpt-6.1-sol, at: 2026-10-12T00:00:00Z }
sources:
  - id: instructions
    resource: ../../../AGENTS.md
    title: Project verification and human gates
  - id: verification
    resource: ../../../scripts/verify.sh
    title: Executable full verification sequence
  - id: test-design
    resource: ../../../.omp/skills/test-design/SKILL.md
    title: Model-derived obligations and permanent-test policy
  - id: bundle-policy
    resource: okf-policy.md
    title: Documentation ownership and maintenance checks
---

# Completion by change class

A work item ends when its acceptance criteria are met and its obligations are
shown with evidence. Apply the relevant class below; behavior changes use the
model-derived obligations from the [test-design skill](../../../.omp/skills/test-design/SKILL.md).

Choose [investigation](#spike--investigation), [bugfix](#bugfix),
[behavior change](#feature--behavior-change), [refactor](#refactor-only),
[documentation](#knowledge--docs-only), or [release](#release), then record
the [checks actually exercised](#commit-gate-and-evidence).

## Spike / investigation

* The question is answered, and the raw output is attached as evidence.
* Knowledge is promoted into this bundle or explicitly discarded; no
  production code is left behind.
* Tests are not required unless the investigation changes behavior.

## Bugfix

* A reproduction fails before the fix and passes after it, in the same work
  item.
* The root cause is named in the commit body.
* Keep a regression check when a plausible recurrence matters; otherwise the
  reproduction may be discarded.

## Feature / behavior change

* Every acceptance criterion has an oracle-backed check that would fail when
  that criterion breaks.
* Changed-code obligations are covered with sensitized checks; state what
  outcome the check makes observable.
* Existing checks are updated to the changed contract.
* For a touched measured hot path, the budget holds or its waiver and reason
  are recorded in [Performance Budget](../architecture/performance-budget.md).

## Refactor-only

* Observable behavior is unchanged, shown by the existing checks and
  verification appropriate to the change.
* No behavior is smuggled in; the commit message says so.
* Add no permanent tests solely to preserve implementation structure.

## Knowledge / docs only

* The knowledge bundle validation command in [AGENTS.md](../../../AGENTS.md)
  passes before commit.
* The directory index lists each direct concept; update `log.md` for a logged
  work item. The validator checks index links, direct-concept coverage, and log
  heading order; reviewers check whether summaries, routes, and entries are
  accurate and current.
* Current claims cite implementation or a named source; historical measurements
  and known limitations remain scoped. Structural validation does not verify
  source truth or authorize a `draft` → `stable` promotion.
* Traverse entry-point and section links, and smoke-check changed runnable
  instructions under the [Bundle Policy](okf-policy.md#maintenance-and-ownership).

## Release

* CI is green at the released HEAD.
* No concept the release depends on is `draft`.
* Residual risk is accepted by the human, in writing, in the release log entry.

# Commit gate and evidence

Before committing, run the full project gate and obtain the human approval
required by [AGENTS.md](../../../AGENTS.md). The command list and actual script
are maintained in [scripts/verify.sh](../../../scripts/verify.sh), invoked by the
[gate command](../../../.omp/commands/gate.md) and pre-commit hook. Do not treat
this concept as a substitute for that executable contract. A green command
result is evidence only for the checks it actually runs. The UI review, review
findings, evidence about user-facing behavior, and human judgments remain
review tasks, not validator or gate guarantees.

No new suppression or baseline entry without a recorded reason. No stubs,
placeholders, no-ops, or `TODO: implement`.

# Not completion signals

Test count, coverage percentage, and defect count never justify completion. A
work item ends when its criteria pass and its relevant obligations are met.
