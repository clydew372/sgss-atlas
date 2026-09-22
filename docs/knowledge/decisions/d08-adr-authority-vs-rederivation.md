---
type: Workflow Decision
title: Recorded decisions over rederivation
description: A landed decision concept is authoritative; agents cite it or record a new one instead of re-deriving design each session.
tags: [workflow, decision]
status: draft
generated: { by: oh-my-pi/deepseek-v4.1-flash, at: 2026-09-22T00:00:00Z }
---

## Winner

Decision authority wins: before designing anything that touches a settled question, an agent consults `docs/knowledge/decisions/` and follows the recorded winner. Silently re-deriving a different answer in a fresh session is prohibited, because rederivation is expensive and divergent.

## How the loser's purpose survives

Architecture authority's purpose (stability across time) survives exactly because the decisions are recorded: rederivation is still allowed, but only by writing a superseding decision concept — the reasoning must be re-argued in the record, not rehashed invisibly.

## Enforced where

The "Knowledge bundle" section of `AGENTS.md`, which requires agents to consult the bundle before designing, and `scripts/okf-validate.ts`, which keeps the decision concepts it points to well-formed.
