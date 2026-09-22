---
type: Workflow Decision
title: Metrics as attention allocators
description: Coverage percentages and complexity counts decide what gets looked at next; only deterministic, attested metrics gate.
tags: [workflow, decision]
status: draft
generated: { by: oh-my-pi/deepseek-v4.1-flash, at: 2026-09-22T00:00:00Z }
---

## Winner

Metrics as attention allocators win: a high complexity count or an unexercised path queues a look, it does not fail a gate. Gates are reserved for the small set of deterministic metrics whose regressions are unambiguous (allocation counts per d17).

## How the loser's purpose survives

The metric gate's purpose (preventing regressions from slipping past a tired reviewer) survives because exactly the deterministic metrics do gate, with attested baselines; the noisy, gameable percentages were never going to hold that line anyway.

## Enforced where

`.omp/skills/performance-budget/SKILL.md` fixes which metrics gate and which only triage, and `clippy.toml` labels its thresholds as review triggers, not targets.
