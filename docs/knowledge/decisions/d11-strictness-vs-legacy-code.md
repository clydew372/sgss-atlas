---
type: Workflow Decision
title: Max-strictness with recorded, scoped relief
description: The strict gates stay on for the whole tree; partially conforming code gets a scoped, recorded suppression, never a lowered global bar.
tags: [workflow, decision]
status: draft
generated: { by: oh-my-pi/openai-codex-gpt-6.1-sol, at: 2026-10-12T00:00:00Z }
sources:
  - id: recording-rule
    resource: ../../../.omp/rules/no-suppression-without-record.md
    title: Edit-time interruption and recording guidance
  - id: ledger
    resource: ../suppressions/index.md
    title: Language-specific suppression records
---

## Winner

Maximum strictness wins: the configured lint set applies everywhere, including to partially conforming or legacy code, and CI turns every warning into a failure. For Rust that set is the [Pragmatic Rust Guidelines](https://microsoft.github.io/rust-guidelines/) M-STATIC-VERIFICATION table. Ratcheting the whole tree down to the weakest module would let new code regress to that level silently.

## How the loser's purpose survives

Leniency's purpose (letting known-imperfect code exist without constant noise) survives as the suppression ledger: each relief is scoped to a lint and a location, names the reason, and names its exit path, so the debt stays visible instead of dissolved into a global threshold.

## Enforced where

The [suppression rule](../../../.omp/rules/no-suppression-without-record.md)
interrupts selected Rust/TypeScript edits matching its patterns; it does not
parse all lint configurations or compare the [ledger](../suppressions/) with
source. Rust, TypeScript, and Python checkers enforce their configured scopes;
reviewers check individually justified relief and recording.
