---
type: Workflow Decision
title: Recorded decisions over rederivation
description: A landed decision concept is authoritative; agents cite it or record a new one instead of re-deriving design each session.
tags: [workflow, decision]
status: draft
generated: { by: oh-my-pi/openai-codex-gpt-6.1-sol, at: 2026-10-12T00:00:00Z }
sources:
  - id: instructions
    resource: ../../../AGENTS.md
    title: Binding knowledge and human approval instructions
  - id: design-review
    resource: ../../../.omp/skills/design-review/SKILL.md
    title: Cite or explicitly supersede significant decisions
---

## Winner

Decision authority wins: before designing anything that touches a settled question, an agent consults `docs/knowledge/decisions/` and follows the recorded winner. Silently re-deriving a different answer in a fresh session is prohibited, because rederivation is expensive and divergent.

## How the loser's purpose survives

Architecture authority's purpose (stability across time) survives exactly because the decisions are recorded: rederivation is still allowed, but only by writing a superseding decision concept — the reasoning must be re-argued in the record, not rehashed invisibly.

## Enforced where

[AGENTS.md](../../../AGENTS.md) directs agents to read the knowledge bundle
and treats its decisions as binding. The [design-review skill](../../../.omp/skills/design-review/SKILL.md)
requires citing or explicitly superseding a recorded decision. The
[validator](../../../scripts/okf-validate.ts) checks structural validity, not
whether an implementation follows a winner or whether a supersession was approved.
