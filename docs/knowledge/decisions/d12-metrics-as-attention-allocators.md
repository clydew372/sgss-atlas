---
type: Workflow Decision
title: Metrics as attention allocators
description: Coverage and complexity measurements guide review; configured lint limits and attested benchmark thresholds have separate gate mechanisms.
tags: [workflow, decision]
status: draft
generated: { by: oh-my-pi/openai-codex-gpt-6.1-sol, at: 2026-10-12T00:00:00Z }
sources:
  - id: thresholds
    resource: ../../../clippy.toml
    title: Complexity thresholds and their review intent
  - id: lint-levels
    resource: ../../../Cargo.toml
    title: Configured deny-level lint groups
  - id: performance
    resource: ../../../.omp/skills/performance-budget/SKILL.md
    title: Deterministic metrics versus noisy timing
---

## Winner

Metrics as attention allocators win: coverage percentages and complexity
measurements do not establish completeness or justify a change on their own.
Deterministic attested metrics defend specific invariants ([d17](d17-deterministic-metric-gates-benchmark.md)).
Separately, complexity lints enabled at deny level can fail the gate; their
thresholds are review triggers, not a target to optimize toward.

## How the loser's purpose survives

The metric gate's purpose survives through deterministic attestation. Selected
strict lint limits also require action when exceeded: simplify the design or
record individually justified relief. Neither a low complexity count nor a
high coverage percentage is evidence that acceptance criteria are met.

## Enforced where

The [performance skill](../../../.omp/skills/performance-budget/SKILL.md)
distinguishes measurement evidence from completion. [clippy.toml](../../../clippy.toml)
states threshold intent; [Cargo.toml](../../../Cargo.toml) determines lint
levels. For example, `too_many_lines` belongs to the denied pedantic group;
calling every complexity threshold informational would misstate the gate.
