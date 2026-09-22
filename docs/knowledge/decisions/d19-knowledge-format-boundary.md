---
type: Workflow Decision
title: OKF bundle vs harness artifact boundary
description: OKF frontmatter lives only under docs/knowledge/; AGENTS.md, skills, rules, hooks, and agents keep their own harness formats.
tags: [workflow, decision]
status: draft
generated: { by: oh-my-pi/deepseek-v4.1-flash, at: 2026-09-22T00:00:00Z }
---

## Winner

The format boundary wins: OKF v0.2 concepts with frontmatter live only under `docs/knowledge/`, while `AGENTS.md`, `.omp/skills/`, `.omp/rules/`, `.omp/hooks/`, and `.omp/agents/` use their own harness formats. Mixing the two would make each unreadable to its own consumer — validators, TTSR rules, and hooks parse their native shapes, not OKF frontmatter.

## How the loser's purpose survives

A single-format knowledge store's purpose (one place to look for the why) survives by linking: each harness artifact names the bundle concept that carries its rationale, so the reasoning is durable in the bundle while the mechanics stay native to the harness.

## Enforced where

`.omp/hooks/pre/artifact-boundary.ts` blocks OKF frontmatter landing in a harness artifact and harness frontmatter landing in a bundle concept, backed by the rule `.omp/rules/okf-boundary.md`.
