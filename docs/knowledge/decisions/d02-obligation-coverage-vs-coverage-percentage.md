---
type: Workflow Decision
title: Obligation coverage over coverage percentage
description: Completeness is claimed per named acceptance criterion, never as a coverage percentage.
tags: [workflow, decision]
status: draft
generated: { by: oh-my-pi/deepseek-v4.1-flash, at: 2026-09-22T00:00:00Z }
---

## Winner

The test-as-contract doctrine wins: a change is done when every named acceptance criterion is exercised by a named test, and that mapping is the only completeness claim. A line- or branch-coverage percentage is not evidence of done.

## How the loser's purpose survives

Coverage tooling survives as a triage instrument. It points the reviewer at unexercised paths that might hide an unpinned obligation; the percentage itself gates nothing and appears in no gate output.

## Enforced where

The obligation checklist in `docs/knowledge/workflow/definition-of-done.md`; the coverage job in `.github/workflows/ci.yml` reports without a threshold.
