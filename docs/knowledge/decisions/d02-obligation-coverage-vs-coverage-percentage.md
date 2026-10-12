---
type: Workflow Decision
title: Obligation coverage over coverage percentage
description: Completeness is claimed per named acceptance criterion, never as a coverage percentage.
tags: [workflow, decision]
status: draft
generated: { by: oh-my-pi/openai-codex-gpt-6-luna, at: 2026-10-12T00:00:00Z }
---

## Winner

The test-as-contract doctrine wins: a change is done when every named acceptance criterion is exercised by a named test, and that mapping is the only completeness claim. A line- or branch-coverage percentage is not evidence of done.

## How the loser's purpose survives

Coverage tooling, when used, survives as a triage instrument: it can point reviewers at unexercised paths that may hide an unpinned obligation. The test-design skill explicitly says coverage is not a completion item or CI gate; this repository's gate has no coverage job or threshold.

## Enforced where

The model-derived obligation guidance in `.omp/skills/test-design/SKILL.md` and the completion contract in `docs/knowledge/workflow/definition-of-done.md`. The gate does not measure coverage.
