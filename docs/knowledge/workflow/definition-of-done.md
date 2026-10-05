---
type: Workflow
title: Definition of Done
description: The per-class completion bar. Every item is machine-checkable or an attached artifact.
tags: [workflow, done, verification]
status: draft
generated: { by: oh-my-pi/deepseek-v4.1-flash, at: 2026-09-22T00:00:00Z }
---

# Classes

A work item is one acceptance-criteria-complete change and one logical commit.
Pick the class, apply its list. There is no universal bar beyond the harness
core (end-to-end behavior, every named criterion, evidence, never advance on
red).

## Spike / investigation

* The question is answered, and the raw output is attached as evidence.
* Knowledge is promoted into this bundle or explicitly discarded; no
  production code is left behind.
* No tests required.

## Bugfix

* A reproduction fails before the fix and passes after it, in the same session.
* The root cause is named in the commit body.
* A regression check is kept only when a plausible bug could recur; otherwise
  the reproduction is discarded.

## Feature / behavior change

* Every acceptance criterion has an oracle-backed check that fails when that
  criterion breaks.
* Obligations of changed code are covered and shown sensitized.
* The touched hot path's budget holds, or the waiver and its reason are
  recorded in [Performance Budget](../architecture/performance-budget.md).
* Existing tests are updated to the changed contract.
* `scripts/okf-validate.ts` passes and the bundle index and log are current.

## Refactor-only

* Observable behavior is unchanged, proven by a same-turn check plus the
  existing suite.
* No behavior is smuggled in; the commit message says so.
* No new permanent tests required.

## Knowledge / docs only

* `scripts/okf-validate.ts` passes.
* `index.md` and `log.md` are current; links and `resource` targets resolve.

## Release

* CI is green at HEAD.
* No concept the release depends on is `draft`.
* Residual risk is accepted by the human, in writing, in the release log entry.

# Universal

* The Rust gate (`cargo fmt --check`, `cargo clippy --workspace --all-targets
  --all-features`, `cargo test --workspace`) and the TypeScript gate
  (`bun run format:check`, `bun run lint`, `bun run typecheck`, `bun test`)
  both exit zero.
* No new suppression or baseline entry without a recorded reason.
* No stubs, placeholders, no-ops, or `TODO: implement`.
* The commit follows the commit contract and the human has approved the gate.

# Explicitly not a completion signal

Test count, coverage percentage, and defect count never justify completion. A
work item ends when its criteria pass and its obligations are met.
