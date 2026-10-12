---
type: Workflow Decision
title: Context budget bounds documentation depth
description: Documentation depth is bounded by the reader's context budget; concepts state the contract and link outward.
tags: [workflow, decision]
status: draft
generated: { by: oh-my-pi/openai-codex-gpt-6.1-sol, at: 2026-10-12T00:00:00Z }
sources:
  - id: okf
    resource: https://github.com/GoogleCloudPlatform/open-knowledge-format/blob/main/SPEC.md
    title: OKF v0.2 concepts and progressive-disclosure indexes
  - id: policy
    resource: ../workflow/okf-policy.md
    title: Project concept ownership and discovery review
  - id: rust-doc-shape
    resource: ../../../.omp/rules/rust-doc-shape.md
    title: Separate Rust comment-shape guidance
---

## Winner

The context budget wins: a concept states its contract briefly before exposing
the detailed sections or linked concepts a task needs. Indexes preview concepts
instead of copying their contracts. Depth is paid for only when a reader needs
it; acceptance criteria, exceptions, and provenance are not discarded to meet
an arbitrary page length.

## How the loser's purpose survives

Documentation rigor survives as structure: typed frontmatter, stable titles, and tags make a concept precisely retrievable, so the rigor lives where the answer is looked up rather than in a wall of text where it was first written.

## Enforced where

[Bundle Policy](../workflow/okf-policy.md#maintenance-and-ownership) makes
discovery and single ownership review obligations. The validator checks index
entries and direct-concept coverage, not prose length or navigation quality.
The [Rust documentation rule](../../../.omp/rules/rust-doc-shape.md) separately
bounds code comments; the HTTP information budget is not a Markdown line budget.
