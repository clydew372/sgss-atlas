---
type: Workflow Decision
title: Per-change loop over agile ceremony
description: The unit of process is one change with explicit human gates, not a cadence of ceremonies.
tags: [workflow, decision]
status: draft
generated: { by: oh-my-pi/deepseek-v4.1-flash, at: 2026-09-22T00:00:00Z }
---

## Winner

The per-change loop wins: elicit, implement, verify, gate — one change at a time. Cadence ceremonies (sprint backlog, estimation, retrospective) are dropped because a solo human plus agents has no cross-team coordination cost for them to amortize.

## How the loser's purpose survives

What ceremony bought — enforced pauses and reflection — survives as explicit human gates at change boundaries rather than calendar boundaries. The gate command stops the loop until one named human approves, which is the retrospective and the planning meeting reduced to what this team actually needs.

## Enforced where

`.omp/commands/gate.md` runs the per-change gate, and the "Human gates" section of `AGENTS.md` names the points where the loop must stop for human approval.
