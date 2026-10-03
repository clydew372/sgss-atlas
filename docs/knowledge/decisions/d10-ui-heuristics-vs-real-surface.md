---
type: Workflow Decision
title: Real-surface verification over UI heuristics
description: A UI change is verified against the real rendered surface, not against checklists of what UIs usually need.
tags: [workflow, decision]
status: draft
generated: { by: oh-my-pi/openai-codex-gpt-6-luna, at: 2026-10-03T00:00:00Z }
---

## Winner

Real-surface verification wins: a UI change is observed on the actual rendered
page (opened, inspected, screenshotted) before it is called done. Heuristic
checklists about common UI failure modes are never accepted as the observation
itself.

## How the loser's purpose survives

Heuristics survive as preparation: they tell the agent which properties to probe (state after interaction, error paths, resize), so the real-surface session is targeted rather than aimless. The pass/fail judgment still comes only from the surface.

## Enforced where

`.omp/skills/ui-work/SKILL.md`, which drives the real-surface session, and the
trigger clause of `.omp/agents/ui-reviewer.md`, which invokes an independent
review for UI changes.
