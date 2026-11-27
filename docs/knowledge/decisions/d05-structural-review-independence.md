---
type: Workflow Decision
title: Structural review independence
description: Deprecated. Fresh-context reviewer agents were the mechanism for seeking independent challenge; the agent harness that defined them was removed.
tags: [workflow, decision]
status: deprecated
generated: { by: oh-my-pi/anthropic-claude-opus-5-5, at: 2026-11-27T00:00:00Z }
---

Deprecated: the agent harness that defined the reviewer roles was removed, and
the files named below no longer exist. Review remains a human activity with no
dedicated reviewer role.

## Winner

Fresh-context review is the chosen way to seek an independent challenge without a separate specialist test team. A new context can reduce anchoring, but does not guarantee the reviewer has not seen implementation reasoning or shares no assumptions.

## How the loser's purpose survives

The specialist tester's purpose survives through the reviewer roles and their adversarial remits. The author should give a reviewer the relevant contract and changed surface; fresh context is a useful boundary, not proof of independence.

## Enforced where

The project defines conditional triggers for `.omp/agents/domain-reviewer.md`
(extraction, encounter, area, or item data) and `.omp/agents/ui-reviewer.md` (UI
changes on the running surface). The role map also describes a generic reviewer
for non-trivial changes. These are available workflow roles, not an automatic CI
gate; record a review only when it was actually requested and performed.
