---
type: Workflow Decision
title: Allocation counts gate, timing informs
description: Deprecated, superseded by d23. The retired encoding benchmark gated on exact allocation counts, with wall-clock timing only informing.
tags: [workflow, decision]
status: deprecated
superseded_by: d23-real-path-evidence-vs-synthetic-benchmark.md
generated: { by: oh-my-pi/deepseek-v4.1-flash, at: 2026-09-22T00:00:00Z }
---

Superseded by [d23](d23-real-path-evidence-vs-synthetic-benchmark.md): the
benchmark and gate described here were retired, and the files named below no
longer exist.

## Winner

The deterministic metric gates: the chosen `into_buffer` encoding path attests 0 allocations over 200 calls, while the naive `per_record` path costs 51,400 (`scripts/baseline/bench-encode.json`). Wall-clock timing informs and may reject only a gross regression (more than 25% over the baseline median).

## How the loser's purpose survives

Timing's purpose (catching slowdowns a user would feel) survives as the coarse secondary check, because on this machine the noise floor produced a 43us outlier against a 32us typical median — timing could never carry the gate alone. In the observed case timing was blind to a deliberate allocation regression that the count caught.

## Enforced where

`scripts/bench-attest.ts` against `scripts/baseline/bench-encode.json`, with the attestation recorded in `docs/knowledge/computations/bench-encode-attestation.md`.
