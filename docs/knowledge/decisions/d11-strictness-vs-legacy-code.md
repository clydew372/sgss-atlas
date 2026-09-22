---
type: Workflow Decision
title: Max-strictness with recorded, scoped relief
description: The strict gates stay on for the whole tree; partially conforming code gets a scoped, recorded suppression, never a lowered global bar.
tags: [workflow, decision]
status: draft
generated: { by: oh-my-pi/deepseek-v4.1-flash, at: 2026-09-22T00:00:00Z }
---

## Winner

Maximum strictness wins: the deny-level lint set applies everywhere, including to partially conforming or legacy code. Ratcheting the whole tree down to the weakest module would let new code regress to that level silently.

## How the loser's purpose survives

Leniency's purpose (letting known-imperfect code exist without constant noise) survives as the suppression ledger: each relief is scoped to a lint and a location, names the reason, and names its exit path, so the debt stays visible instead of dissolved into a global threshold.

## Enforced where

`.omp/rules/no-suppression-without-record.md` (a TTSR `condition` fires on an unannotated allow) and the ledger in `docs/knowledge/suppressions/rust-lints.md` and `docs/knowledge/suppressions/typescript-lints.md`.
