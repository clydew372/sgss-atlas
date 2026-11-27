---
type: Workflow Decision
title: Performance decided at design stage
description: Data structure and allocation behavior are chosen at design time, not patched in after profiling.
tags: [workflow, decision]
status: draft
generated: { by: oh-my-pi/anthropic-claude-opus-5-5, at: 2026-11-27T00:00:00Z }
sources:
  - id: serving
    resource: ../architecture/dataset-ingestion-and-area-serving.md
    title: Set-based reads and PostgreSQL-assembled responses
  - id: prototype
    resource: "scope: git history; docs/knowledge/prototypes/response-encoding.md before its removal"
    title: Retired synthetic encoder comparison
---

## Winner

Design-stage performance wins: the [serving design](../architecture/dataset-ingestion-and-area-serving.md)
reads each response in one set-based statement and forwards the JSON document
PostgreSQL assembles, a structure that later tuning could not retrofit. The
earlier response-encoding prototype
compared Rust serializers for a synthetic payload; that question no longer
arises on the response path. Choose a performance-friendly structure early,
then measure the implemented path.

## How the loser's purpose survives

"Don't optimize prematurely" survives as: no micro-optimization without a measured budget breach. Choosing structures at design time is not premature — it is the only moment the choice is cheap, and the measured baseline keeps later tuning honest.

## Enforced where

Review of serving and importer changes guides implementation;
the [performance budget](../architecture/performance-budget.md) names
component-specific metrics and the commands that measure the served path.
