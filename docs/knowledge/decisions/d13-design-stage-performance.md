---
type: Workflow Decision
title: Performance decided at design stage
description: Data structure and allocation behavior are chosen at design time, not patched in after profiling.
tags: [workflow, decision]
status: draft
generated: { by: oh-my-pi/deepseek-v4.1-flash, at: 2026-09-22T00:00:00Z }
---

## Winner

Design-stage performance wins: the response-encoding prototype for the area-list payload showed that structure (encoding into a reused buffer) attests 0 allocations over 200 calls where the naive per-record path costs 51,400. That gap is bought by the shape of the design; micro-tuning after the fact cannot recover it.

## How the loser's purpose survives

"Don't optimize prematurely" survives as: no micro-optimization without a measured budget breach. Choosing structures at design time is not premature — it is the only moment the choice is cheap, and the measured baseline keeps later tuning honest.

## Enforced where

`.omp/rules/rust-hot-path.md` (allocation rules for the hot path) and the budget in `docs/knowledge/architecture/performance-budget.md`, attested by `scripts/bench-attest.ts`.
