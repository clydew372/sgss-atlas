---
type: Workflow Decision
title: Panics signal bugs, errors signal expected failure
description: Rust follows the Pragmatic Rust Guidelines panic policy; detected programming bugs panic, while client input, database and I/O failures are values.
tags: [workflow, decision]
status: draft
generated: { by: oh-my-pi/openai-codex-gpt-6-luna, at: 2026-10-12T00:00:00Z }
sources:
  - id: guidelines
    resource: "scope: authoring-workstation checkout; outside this repository at /home/clydew372/projects/refs/rust-guidelines/src/guidelines/correctness"
    title: Pragmatic Rust Guidelines, M-PANIC-IS-STOP and M-PANIC-ON-BUG
---

## Winner

The Pragmatic Rust Guidelines win over blanket `panic`/`unwrap`/`expect`
denials. A panic means "stop the program" (M-PANIC-IS-STOP) and is reserved for
detected programming bugs and violated invariants (M-PANIC-ON-BUG). Anything a
caller, client, dataset or database can cause is returned as `Result`: request
handlers map it to a deliberate JSON error, and the binaries use `anyhow`
(M-APP-ERROR).

## How the loser's purpose survives

The deny set's purpose was to keep one bad request from taking down the
service. That survives because every request-reachable failure is still an
error value; only states the program itself guarantees impossible may panic,
and a panic message names the broken invariant (M-PANIC-MESSAGE). The release
profile keeps `panic = "abort"`, so such a bug stops the process visibly rather
than continuing in an unknown state.

## Enforced where

Review against the guideline checklist. Tests may use `expect` freely.
