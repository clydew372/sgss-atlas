---
type: Workflow Decision
title: Per-change loop over agile ceremony
description: The unit of process is one change with explicit human gates, not a cadence of ceremonies.
tags: [workflow, decision]
status: draft
generated: { by: oh-my-pi/openai-codex-gpt-6-luna, at: 2026-10-12T00:00:00Z }
---

## Winner

The per-change loop wins: elicit, implement, verify, gate — one change at a time. Cadence ceremonies (sprint backlog, estimation, retrospective) are dropped because a solo human plus agents has no cross-team coordination cost for them to amortize.

## How the loser's purpose survives

What ceremony bought — reflection and explicit pauses — is handled by per-change planning, verification, and the human gates named in `AGENTS.md`. The gate command runs checks; it does not itself approve a change or stop for human approval.

## Enforced where

`.omp/commands/gate.md` specifies the verification command. `AGENTS.md` requires human approval before committing after the gate, and names the separate human-only release, merge, deploy, and external-posting actions.
