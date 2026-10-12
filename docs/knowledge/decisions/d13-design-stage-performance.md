---
type: Workflow Decision
title: Performance decided at design stage
description: Data structure and allocation behavior are chosen at design time, not patched in after profiling.
tags: [workflow, decision]
status: draft
generated: { by: oh-my-pi/openai-codex-gpt-6.1-sol, at: 2026-10-12T00:00:00Z }
sources:
  - id: prototype
    resource: ../prototypes/response-encoding.md
    title: Synthetic encoder designs, measurements, and limits
  - id: performance
    resource: ../../../.omp/skills/performance-budget/SKILL.md
    title: Performance-friendly design versus measured implementation
---

## Winner

Design-stage performance wins: the [response-encoding prototype](../prototypes/response-encoding.md)
shows how caller-owned buffer reuse changes allocation behavior relative to
per-record assembly. Its measured numbers and limits belong to that prototype;
they describe a synthetic benchmark, not production HTTP serialization.
Choose a performance-friendly structure early, then measure the implemented path.

## How the loser's purpose survives

"Don't optimize prematurely" survives as: no micro-optimization without a measured budget breach. Choosing structures at design time is not premature — it is the only moment the choice is cheap, and the measured baseline keeps later tuning honest.

## Enforced where

The [hot-path rule](../../../.omp/rules/rust-hot-path.md) guides implementation;
the [performance budget](../architecture/performance-budget.md) names
component-specific metrics. `scripts/bench-attest.ts` enforces only the
synthetic encoding benchmark, not the entire response path.
