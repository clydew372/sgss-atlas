---
type: Workflow Decision
title: Scoped relief for transitive syn duplication
description: "`clippy::multiple_crate_versions` is allowed for two transitive syn majors the repository cannot resolve; the rest of the cargo group stays at warn, which the gate denies."
tags: [workflow, decision]
status: draft
generated: { by: oh-my-pi/anthropic-claude-opus-5-5, at: 2026-11-27T00:00:00Z }
---

## Winner

The scoped relief wins: the `cargo` clippy group stays at `warn`, which the gate's
`-D warnings` makes fatal, and only `clippy::multiple_crate_versions` is allowed, because `Cargo.lock` resolves `syn` 2.0.119 and 3.0.6 transitively via derive macros and this repository cannot force convergence. Disabling the whole group to silence one unactionable lint would hide real cargo-group findings.

## How the loser's purpose survives

The cargo group's purpose (dependency hygiene stays visible) survives because the relief is scoped to a single lint, recorded here, and re-examined whenever the lockfile changes — the duplication remains a visible, owned fact rather than silent noise.

## Enforced where

The `multiple_crate_versions = "allow"` entry with its rationale comment in `Cargo.toml`, listed in the ledger `docs/knowledge/suppressions/rust-lints.md` and held to the recording rule `.omp/rules/no-suppression-without-record.md`.
