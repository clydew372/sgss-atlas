---
type: Workflow Decision
title: Per-change loop over agile ceremony
description: The unit of process is one change with explicit human gates, not a cadence of ceremonies.
tags: [workflow, decision]
status: draft
generated: { by: oh-my-pi/anthropic-claude-opus-5-5, at: 2026-11-27T00:00:00Z }
---

## Winner

The per-change loop wins: elicit, implement, verify, gate — one change at a time. Cadence ceremonies (sprint backlog, estimation, retrospective) are dropped because a solo human plus agents has no cross-team coordination cost for them to amortize.

## How the loser's purpose survives

What ceremony bought — reflection and explicit pauses — is handled by per-change planning, verification, and human approval of each commit. The gate runs checks; it does not itself approve a change.

## Enforced where

`scripts/verify.sh`, run by the pre-commit hook and CI, is the gate. Approving a commit, release, merge, or deploy remains a human action that nothing in the repository enforces.
