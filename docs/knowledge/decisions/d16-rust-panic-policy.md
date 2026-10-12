---
type: Workflow Decision
title: Unrepresentable invalid states over panics
description: Rust lint policy forbids explicit panic, unwrap, and expect paths; it reduces request-wide failure risk but cannot guarantee that every request or dependency is panic-free.
tags: [workflow, decision]
status: draft
generated: { by: oh-my-pi/openai-codex-gpt-6-luna, at: 2026-10-12T00:00:00Z }
---

## Winner

The deny set wins: `clippy::panic`, `clippy::unwrap_used`, and `clippy::expect_used` are denied, with `unwrap_in_result` also denied. This prevents those explicit source patterns from becoming ordinary error handling. It does not prove that all code paths or dependencies are panic-free; request-boundary failures should be represented with types and `Result`.

## How the loser's purpose survives

The intended benefit is limiting failures to a request rather than accepting abort-prone code as a normal path. Since the release profile uses `panic = "abort"`, an actual panic can still abort the process; lint policy and review reduce that risk but do not make it impossible.

## Enforced where

The `deny` entries for `panic`, `unwrap_used`, `expect_used`, and `unwrap_in_result` in the `[workspace.lints.clippy]` table of `Cargo.toml`, run with `--all-targets --all-features` by the clippy job in `.github/workflows/ci.yml` and the `.githooks/pre-commit` hook.
