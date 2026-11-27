---
type: Workflow Decision
title: Simplicity unless the budget demands complexity
description: The simpler design wins over performance-driven complexity unless an attested budget metric shows the simple one fails.
tags: [workflow, decision]
status: draft
generated: { by: oh-my-pi/anthropic-claude-opus-5-5, at: 2026-11-27T00:00:00Z }
sources:
  - id: budget
    resource: ../architecture/performance-budget.md
    title: Component-specific measurement scope
---

## Winner

Simplicity wins by default: when a performance-driven complex design and a simpler one both meet the [performance budget](../architecture/performance-budget.md), the simpler one lands. Strict lint gates exist to keep the tree readable by future sessions, not just fast.

## How the loser's purpose survives

Complexity's purpose survives by having to pay for itself: performance-driven
complexity needs evidence that the simpler design misses the relevant budget.
The budget's attested rows cover named components, not every API, map, or
database choice. Selected complexity lints may require refactoring or
individually justified relief; their thresholds are not performance evidence.

## Enforced where

Review weighs candidate designs, their consequences, and testability.
The [performance budget](../architecture/performance-budget.md) supplies the
component-specific metric and evidence scope; clippy's pedantic group supplies
its default function-length trigger (100 lines). Review judges
the trade-off; no gate automatically proves a complexity addition necessary.
