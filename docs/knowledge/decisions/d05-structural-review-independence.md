---
type: Workflow Decision
title: Structural review independence
description: Independent review is achieved structurally with fresh-context reviewer agents, not socially with a specialist test team.
tags: [workflow, decision]
status: draft
generated: { by: oh-my-pi/deepseek-v4.1-flash, at: 2026-09-22T00:00:00Z }
---

## Winner

Solo developer plus agents wins: there is no separate specialist tester team. Independence is structural — review runs in fresh-context agent sessions that never saw the implementation reasoning, so the reviewer is not anchored to the author's assumptions.

## How the loser's purpose survives

The specialist tester's purpose (a mind that does not share the author's blind spots) survives because the reviewer agents receive the contracts and the changed surface, not the author's rationale, and are triggered regardless of who wrote the change.

## Enforced where

The trigger clauses of `.omp/agents/domain-reviewer.md` (any change to extraction logic, encounter modelling, or area/item records) and `.omp/agents/ui-reviewer.md` (any change to the map or table UI).
