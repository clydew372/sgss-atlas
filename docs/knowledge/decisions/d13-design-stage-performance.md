---
type: Workflow Decision
title: Performance decided at design stage
description: Data structure and allocation behavior are chosen at design time, not patched in after profiling.
tags: [workflow, decision]
status: draft
generated: { by: oh-my-pi/openai-codex-gpt-6.1-sol, at: 2026-10-12T00:00:00Z }
sources:
  - id: serving
    resource: ../architecture/dataset-ingestion-and-area-serving.md
    title: Set-based reads and PostgreSQL-assembled responses
  - id: prototype
    resource: ../prototypes/response-encoding.md
    title: Retired synthetic encoder comparison
  - id: performance
    resource: ../../../.omp/skills/performance-budget/SKILL.md
    title: Performance-friendly design versus measured implementation
---

## Winner

Design-stage performance wins: the [serving design](../architecture/dataset-ingestion-and-area-serving.md)
reads each response in one set-based statement and forwards the JSON document
PostgreSQL assembles, a structure that later tuning could not retrofit. The
earlier [response-encoding prototype](../prototypes/response-encoding.md)
compared Rust serializers for a synthetic payload; that question no longer
arises on the response path. Choose a performance-friendly structure early,
then measure the implemented path.

## How the loser's purpose survives

"Don't optimize prematurely" survives as: no micro-optimization without a measured budget breach. Choosing structures at design time is not premature — it is the only moment the choice is cheap, and the measured baseline keeps later tuning honest.

## Enforced where

The [hot-path rule](../../../.omp/rules/rust-hot-path.md) guides implementation;
the [performance budget](../architecture/performance-budget.md) names
component-specific metrics and the commands that measure the served path.
