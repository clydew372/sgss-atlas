---
type: Workflow Decision
title: Real-path evidence over a synthetic benchmark
description: The synthetic response-encoding benchmark and its allocation gate are retired; response performance is evidenced on the served path. Supersedes d17.
tags: [workflow, decision, performance]
status: draft
generated: { by: oh-my-pi/anthropic-claude-opus-5-5, at: 2026-11-27T00:00:00Z }
sources:
  - id: superseded
    resource: d17-deterministic-metric-gates-benchmark.md
    title: Allocation counts gate, timing informs
  - id: budget
    resource: ../architecture/performance-budget.md
    title: Component-specific metrics and evidence scope
  - id: fitness
    resource: "scope: authoring-workstation corpus digest; outside this repository at /home/clydew372/MEGA/library/books/software-architecture/chapters/chapter-06.md"
    title: Fundamentals of Software Architecture — fitness functions and weak measures
  - id: metrics
    resource: "scope: authoring-workstation corpus digest; outside this repository at /home/clydew372/MEGA/library/books/software-testing/chapters/chapter-07.md"
    title: Software Testing Techniques — retire worn-out metrics
---

## Context

[d17](d17-deterministic-metric-gates-benchmark.md) gated every commit on the
allocation count of `crates/bench`, a prototype that serialized a synthetic
area-list payload with `serde_json`. It was never wired to the API. Every data
route now forwards a JSON document that PostgreSQL assembles, so no Rust
serializer is on the response path, and the area list it modelled no longer
exists. The gate therefore attested a property of code the product does not
contain while costing a crate, three scripts, a machine-local baseline and a
gate step.

## Winner

Real-path evidence wins: the benchmark crate, its attester, baseline and gate
step are removed. Response performance is evidenced where users pay for it, by
the end-to-end [area-detail attestation](../computations/bench-area-api-attestation.md)
and the [performance budget](../architecture/performance-budget.md). A fitness
function that guards no live characteristic gives false confidence; a metric
whose subject has changed is retired rather than maintained.

## How the loser's purpose survives

The synthetic gate's purpose, an exact and noise-free regression check, survives
as the rule for any future gate: when a hot path gains one, it measures the
served code and prefers a deterministic metric (allocations, bytes moved, query
counts) over wall-clock time, as the
[performance skill](../../../.omp/skills/performance-budget/SKILL.md) states.
The banned response shapes remain review obligations in the
[hot-path rule](../../../.omp/rules/rust-hot-path.md). The
[Response Encoding prototype](../prototypes/response-encoding.md) remains as
history; its harness is recoverable from git.

## Consequences

No performance metric runs in the commit gate. The area-detail p95 check needs a
populated dataset and a running API, so it is run on demand, not per commit.

## Enforced where

`scripts/verify.sh` no longer runs a benchmark step; `bun run bench:areas`
measures the served area-detail route.
