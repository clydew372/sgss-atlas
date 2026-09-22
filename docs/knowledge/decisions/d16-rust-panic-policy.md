---
type: Workflow Decision
title: Unrepresentable invalid states over panics
description: The clippy deny set stands; invalid states are made unrepresentable with newtypes and Result, so a request can never abort the process.
tags: [workflow, decision]
status: draft
generated: { by: oh-my-pi/deepseek-v4.1-flash, at: 2026-09-22T00:00:00Z }
---

## Winner

The deny set wins: `clippy::panic`, `clippy::unwrap_used`, and `clippy::expect_used` are denied outright, because this is a long-running server and a single malformed request must never abort the process. Invalid states are prevented by type — parsed into newtypes at the boundary — and recoverable failures are returned as `Result`.

## How the loser's purpose survives

M-PANIC-ON-BUG's purpose (never continuing in a corrupt state) survives structurally: corruption is made unrepresentable by construction rather than detected at runtime, and an uncaught bug surfaces as a logged error response for that request, which is observable and recoverable instead of fatal for every connection.

## Enforced where

The `deny` entries for `panic`, `unwrap_used`, `expect_used`, and `unwrap_in_result` in the `[workspace.lints.clippy]` table of `Cargo.toml`, run with `--all-targets --all-features` by the clippy job in `.github/workflows/ci.yml` and the `.githooks/pre-commit` hook.
