---
type: Workflow Decision
title: Scoped relief for transitive syn duplication
description: clippy::multiple_crate_versions stays allowed at priority 1 for two transitive syn majors the repository cannot resolve; the cargo group stays denied.
tags: [workflow, decision]
status: draft
generated: { by: oh-my-pi/deepseek-v4.1-flash, at: 2026-09-22T00:00:00Z }
---

## Winner

The scoped relief wins: the `cargo` clippy group remains at deny, and only `clippy::multiple_crate_versions` is allowed at priority 1, because `Cargo.lock` resolves `syn` 2.0.119 and 3.0.6 transitively via derive macros and this repository cannot force convergence. Disabling the whole group to silence one unactionable lint would hide real cargo-group findings.

## How the loser's purpose survives

The cargo group's purpose (dependency hygiene stays visible) survives because the relief is scoped to a single lint, recorded here, and re-examined whenever the lockfile changes — the duplication remains a visible, owned fact rather than silent noise.

## Enforced where

The `multiple_crate_versions = { level = "allow", priority = 1 }` entry with its rationale comment in `Cargo.toml`, listed in the ledger `docs/knowledge/suppressions/rust-lints.md` and held to the recording rule `.omp/rules/no-suppression-without-record.md`.
