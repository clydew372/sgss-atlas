---
type: Workflow Decision
title: Simplicity unless the budget demands complexity
description: The simpler design wins over performance-driven complexity unless an attested budget metric shows the simple one fails.
tags: [workflow, decision]
status: draft
generated: { by: oh-my-pi/deepseek-v4.1-flash, at: 2026-09-22T00:00:00Z }
---

## Winner

Simplicity wins by default: when a performance-driven complex design and a simpler one both meet the deterministic budget (allocation counts, d17), the simpler one lands. Max-strictness gates and complexity thresholds exist to keep the tree readable by future sessions, not just fast.

## How the loser's purpose survives

Complexity's purpose (buying performance) survives by having to pay for itself: a complex design is permitted only when `scripts/bench-attest.ts` shows the simple design breaching the recorded budget, and the winning complexity is itself kept inside the complexity thresholds in `clippy.toml`.

## Enforced where

`.omp/skills/design-review/SKILL.md` (a complexity addition needs an attested budget justification) and the review-trigger thresholds in `clippy.toml` (cognitive-complexity 10, too-many-lines 100).
