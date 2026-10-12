---
type: Workflow Decision
title: Obligation coverage over coverage percentage
description: Completeness is claimed per named acceptance criterion, never as a coverage percentage.
tags: [workflow, decision]
status: draft
generated: { by: oh-my-pi/openai-codex-gpt-6.1-sol, at: 2026-10-12T00:00:00Z }
sources:
  - id: test-design
    resource: ../../../.omp/skills/test-design/SKILL.md
    title: Criterion-derived checks and permanent-test policy
  - id: completion
    resource: ../workflow/definition-of-done.md
    title: Evidence by change class
---

## Winner

The test-as-contract doctrine wins: a change is done when every named acceptance
criterion is exercised by a named oracle-backed check, and that mapping is the
completeness claim. A check may be a retained regression test, a throwaway smoke
scenario, inspection, or measurement appropriate to the criterion; it need not
add a permanent test. A line- or branch-coverage percentage is not evidence of done.

## How the loser's purpose survives

Coverage tooling, when used, survives as a triage instrument: it can point reviewers at unexercised paths that may hide an unpinned obligation. The test-design skill explicitly says coverage is not a completion item or CI gate; this repository's gate has no coverage job or threshold.

## Enforced where

The model-derived obligation guidance in `.omp/skills/test-design/SKILL.md` and the completion contract in `docs/knowledge/workflow/definition-of-done.md`. The gate does not measure coverage.
