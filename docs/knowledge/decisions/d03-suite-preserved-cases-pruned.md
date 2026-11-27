---
type: Workflow Decision
title: The suite is preserved, cases are pruned
description: The suite as a whole survives, but individual cases are pruned when their contract dies, avoiding the pesticide paradox.
tags: [workflow, decision]
status: draft
generated: { by: oh-my-pi/anthropic-claude-opus-5-5, at: 2026-11-27T00:00:00Z }
---

## Winner

Pruning wins: the suite is curated, not append-only. A case whose contract no longer exists (the behavior was deliberately changed or removed) is deleted alongside that behavior; a case that can no longer fail reads as green signal and hides real regressions.

## How the loser's purpose survives

Preservation survives as recoverability: every pruned case remains in git history, and a pruning may only land after any live obligation that case alone defended is re-pinned by a replacement case.

## Enforced where

The [completion contract](../workflow/definition-of-done.md) determines when an individual test has no live obligation to protect; review removes dead cases alongside the behavior they defended.
