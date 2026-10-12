---
type: Workflow Decision
title: Simplicity unless the budget demands complexity
description: The simpler design wins over performance-driven complexity unless an attested budget metric shows the simple one fails.
tags: [workflow, decision]
status: draft
generated: { by: oh-my-pi/openai-codex-gpt-6.1-sol, at: 2026-10-12T00:00:00Z }
sources:
  - id: design
    resource: ../../../.omp/skills/design-review/SKILL.md
    title: Design candidates, consequences, and evidence
  - id: budget
    resource: ../architecture/performance-budget.md
    title: Component-specific measurement scope
  - id: lint-thresholds
    resource: ../../../clippy.toml
    title: Complexity review thresholds
---

## Winner

Simplicity wins by default: when a performance-driven complex design and a simpler one both meet the deterministic budget (allocation counts, d17), the simpler one lands. Max-strictness gates and complexity thresholds exist to keep the tree readable by future sessions, not just fast.

## How the loser's purpose survives

Complexity's purpose survives by having to pay for itself: performance-driven
complexity needs evidence that the simpler design misses the relevant budget.
The encoding attester applies only to its synthetic benchmark, not every API,
map, or database choice. Selected complexity lints may require refactoring or
individually justified relief; their thresholds are not performance evidence.

## Enforced where

The [design-review skill](../../../.omp/skills/design-review/SKILL.md) requires
candidate designs, performance dispositions, consequences, and testability.
The [performance budget](../architecture/performance-budget.md) supplies the
component-specific metric and evidence scope; [clippy.toml](../../../clippy.toml)
supplies review thresholds (cognitive complexity 10, lines 100). Review judges
the trade-off; no gate automatically proves a complexity addition necessary.
