---
type: Workflow Decision
title: Permanent tests over test volume
description: A permanent test earns its place by defending an observable contract that a plausible change could break.
tags: [workflow, decision, testing]
status: draft
generated: { by: oh-my-pi/openai-codex-gpt-6.1-sol, at: 2026-10-12T00:00:00Z }
sources:
  - id: test-rule
    resource: ../../../.omp/rules/no-tautological-tests.md
    title: Review guidance banning tautological test shapes
  - id: test-design
    resource: ../../../.omp/skills/test-design/SKILL.md
    title: Permanent-test admission criteria
---

## Winner

Tests-as-permanent-load wins: a test enters the suite only when it defends an observable contract that a plausible change would break. Model-based case generation and coverage-driven volume never justify adding a case on their own.

## How the loser's purpose survives

Model-based and boundary exploration still run as throwaway scripts while a change is in flight. When they surface a real fault, the contract it violates is distilled into one permanent case; the remaining generated cases are discarded with the script.

## Enforced where

The [no-tautological-tests rule](../../../.omp/rules/no-tautological-tests.md)
and [test-design skill](../../../.omp/skills/test-design/SKILL.md) guide test
selection and review. The rule has path globs and a reviewer remit, not an AST
check or a `condition` that detects tautologies. The gate runs existing tests;
it does not prove that each test earns its place.
