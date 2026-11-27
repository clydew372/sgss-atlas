---
type: Workflow Decision
title: Memory safety over undefined behaviour
description: "`unsafe` code is forbidden at the workspace level; no speed claim justifies an undefined-behaviour contract."
tags: [workflow, decision]
status: draft
generated: { by: oh-my-pi/openai-codex-gpt-6.1-sol, at: 2026-10-12T00:00:00Z }
sources:
  - id: lint-policy
    resource: ../../../Cargo.toml
    title: Workspace unsafe-code prohibition
  - id: performance-policy
    resource: ../../../.omp/skills/performance-budget/SKILL.md
    title: Correctness and memory safety precede performance
---

## Winner

Memory safety wins: `unsafe_code = "forbid"` applies to the whole workspace, and no performance argument may open an escape hatch. A bug that corrupts memory in a long-running server is strictly worse than a slow response.

## How the loser's purpose survives

The performance goal survives through safe structural choices: ownership,
borrowing, batching, and data organization. Those choices permit optimization;
they do not prove that safe code matches every hypothetical unsafe design.
Any gain must be measured within the relevant workload and budget.

## Enforced where

The `unsafe_code = "forbid"` entry in the `[workspace.lints.rust]` table of `Cargo.toml`, compiled with `--all-targets --all-features` by the clippy job in `.github/workflows/ci.yml`.
