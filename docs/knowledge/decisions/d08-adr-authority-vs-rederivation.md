---
type: Workflow Decision
title: Recorded decisions over rederivation
description: Deprecated. Agents were bound to cite a landed decision or record a new one instead of re-deriving design; the agent instructions enforcing it were removed.
tags: [workflow, decision]
status: deprecated
generated: { by: oh-my-pi/anthropic-claude-opus-5-5, at: 2026-11-27T00:00:00Z }
---

Deprecated: the agent instructions and design-review skill that enforced this
were removed, and the files named below no longer exist. Decisions still bind
until superseded, as the [decision index](index.md) states.

## Winner

Decision authority wins: before designing anything that touches a settled question, an agent consults `docs/knowledge/decisions/` and follows the recorded winner. Silently re-deriving a different answer in a fresh session is prohibited, because rederivation is expensive and divergent.

## How the loser's purpose survives

Architecture authority's purpose (stability across time) survives exactly because the decisions are recorded: rederivation is still allowed, but only by writing a superseding decision concept — the reasoning must be re-argued in the record, not rehashed invisibly.

## Enforced where

`AGENTS.md` directed agents to read the knowledge bundle
and treated its decisions as binding. The design-review skill
required citing or explicitly superseding a recorded decision. The
[validator](../../../scripts/okf-validate.ts) checks structural validity, not
whether an implementation follows a winner or whether a supersession was approved.
