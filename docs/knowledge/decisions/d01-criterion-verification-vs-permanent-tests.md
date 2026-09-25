---
type: Workflow Decision
title: Permanent tests over test volume
description: A permanent test earns its place by defending an observable contract that a plausible change could break.
tags: [workflow, decision, testing]
status: draft
generated: { by: oh-my-pi/deepseek-v4.1-flash, at: 2026-09-22T00:00:00Z }
---

## Winner

Tests-as-permanent-load wins: a test enters the suite only when it defends an observable contract that a plausible change would break. Model-based case generation and coverage-driven volume never justify adding a case on their own.

## How the loser's purpose survives

Model-based and boundary exploration still run as throwaway scripts while a change is in flight. When they surface a real fault, the contract it violates is distilled into one permanent case; the remaining generated cases are discarded with the script.

## Enforced where

The TTSR rule `.omp/rules/no-tautological-tests.md` (its `condition` flags tests that only assert plumbing or defaults), together with the verification guidance line in the "Verification commands" section of `AGENTS.md`.
