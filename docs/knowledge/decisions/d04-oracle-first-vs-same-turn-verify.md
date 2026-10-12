---
type: Workflow Decision
title: Same-turn implement-and-verify over oracle-first staging
description: A change and its verification land in the same turn, with the oracle written before the fix inside that turn.
tags: [workflow, decision]
status: draft
generated: { by: oh-my-pi/openai-codex-gpt-6.1-sol, at: 2026-10-12T00:00:00Z }
sources:
  - id: test-design
    resource: ../../../.omp/skills/test-design/SKILL.md
    title: Criterion then oracle then implementation and execution
---

## Winner

Same-turn implement-and-verify wins: nothing is handed over with "tests come later" — the reproduction and the fix are delivered together, and the change is not called done until the reproduction no longer triggers.

## How the loser's purpose survives

"Start testing before coding" survives inside the turn: the oracle (a failing reproduction or an expected output) is written before the fix, so the test still precedes the code even though both arrive together. This keeps the oracle from being fitted to whatever the code happens to do.

## Enforced where

The [test-design skill](../../../.omp/skills/test-design/SKILL.md) orders
criterion → oracle → obligations before implementation, then execution and
comparison. [Definition of Done](../workflow/definition-of-done.md) requires
the same-work-item evidence. This is session/review guidance, not an automated
gate proving the order in which an author worked.
