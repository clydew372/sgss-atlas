---
type: Workflow Decision
title: Requirements as machine-consumable concepts
description: Elicited requirements land as OKF concepts with structured frontmatter instead of baselined prose documents.
tags: [workflow, decision]
status: draft
generated: { by: oh-my-pi/deepseek-v4.1-flash, at: 2026-09-22T00:00:00Z }
---

## Winner

Machine-consumable criteria win: each elicited requirement becomes an OKF concept with typed frontmatter and tags, so agents can query obligations by type or tag instead of re-reading a prose document and re-interpreting it every session.

## How the loser's purpose survives

The elicitation discipline survives in `.omp/skills/requirement-elicitation/SKILL.md`: the interview, clarification, and baselining steps still happen, but their output is transcribed into concepts rather than signed off as a frozen document.

## Enforced where

`.omp/skills/requirement-elicitation/SKILL.md` for the elicitation step, and `scripts/okf-validate.ts`, which rejects a concept whose frontmatter does not parse or lacks the required fields.
