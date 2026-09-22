---
type: Workflow Decision
title: Context budget bounds documentation depth
description: Documentation depth is bounded by the reader's context budget; concepts state the contract and link outward.
tags: [workflow, decision]
status: draft
generated: { by: oh-my-pi/deepseek-v4.1-flash, at: 2026-09-22T00:00:00Z }
---

## Winner

The context budget wins: every concept states its contract in a few sentences and links outward for detail, instead of accumulating exhaustive prose that no agent session can afford to read. Depth is paid for only when a reader actually needs it.

## How the loser's purpose survives

Documentation rigor survives as structure: typed frontmatter, stable titles, and tags make a concept precisely retrievable, so the rigor lives where the answer is looked up rather than in a wall of text where it was first written.

## Enforced where

`.omp/rules/rust-doc-shape.md` bounds doc comment shape on the code side, and `docs/knowledge/architecture/interface-information-budget.md` fixes the per-artifact budget this concept itself follows.
