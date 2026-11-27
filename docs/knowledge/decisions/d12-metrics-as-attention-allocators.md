---
type: Workflow Decision
title: Metrics as attention allocators
description: Coverage and complexity measurements guide review; configured lint limits and attested budget thresholds have separate gate mechanisms.
tags: [workflow, decision]
status: draft
generated: { by: oh-my-pi/anthropic-claude-opus-5-5, at: 2026-11-27T00:00:00Z }
sources:
  - id: lint-levels
    resource: ../../../Cargo.toml
    title: Configured lint groups
  - id: performance
    resource: ../../../.omp/skills/performance-budget/SKILL.md
    title: Deterministic metrics versus noisy timing
---

## Winner

Metrics as attention allocators win: coverage percentages and complexity
measurements do not establish completeness or justify a change on their own.
Attested metrics defend specific budgets on the served path ([d23](d23-real-path-evidence-vs-synthetic-benchmark.md)).
Separately, complexity lints enabled at `warn` fail the gate, which runs clippy
with `-D warnings`; their
thresholds are review triggers, not a target to optimize toward.

## How the loser's purpose survives

The metric gate's purpose survives through attestation of named budgets. Selected
strict lint limits also require action when exceeded: simplify the design or
record individually justified relief. Neither a low complexity count nor a
high coverage percentage is evidence that acceptance criteria are met.

## Enforced where

The [performance skill](../../../.omp/skills/performance-budget/SKILL.md)
distinguishes measurement evidence from completion. [Cargo.toml](../../../Cargo.toml)
determines lint levels and [`scripts/verify.sh`](../../../scripts/verify.sh)
denies warnings. For example, `too_many_lines`
belongs to the pedantic group at its default threshold; calling every
complexity threshold informational would misstate the gate.
