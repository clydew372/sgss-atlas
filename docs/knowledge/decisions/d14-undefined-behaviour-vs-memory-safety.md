---
type: Workflow Decision
title: Memory safety over undefined behaviour
description: unsafe code is forbidden at the workspace level; no speed claim justifies an undefined-behaviour contract.
tags: [workflow, decision]
status: draft
generated: { by: oh-my-pi/deepseek-v4.1-flash, at: 2026-09-22T00:00:00Z }
---

## Winner

Memory safety wins: `unsafe_code = "forbid"` applies to the whole workspace, and no performance argument may open an escape hatch. A bug that corrupts memory in a long-running server is strictly worse than a slow response.

## How the loser's purpose survives

UB's purpose (squeezing speed beyond what safe code allows) survives through the design-stage route of d13: the speed is bought structurally with borrowed buffers, static tables, and zero-copy parsing inside safe code, so nothing is left on the table that UB would have bought.

## Enforced where

The `unsafe_code = "forbid"` entry in the `[workspace.lints.rust]` table of `Cargo.toml`, compiled with `--all-targets --all-features` by the clippy job in `.github/workflows/ci.yml`.
