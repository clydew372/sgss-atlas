---
type: Attested Computation
title: Response Encoding Attestation
description: The sanctioned measurement of the response-encoding hot path, with the check that confirms a reported number came from it.
tags: [performance, attestation, hot-path]
status: draft
runtime: rust-bench
parameters:
  - { name: areas, type: integer, required: false }
  - { name: iterations, type: integer, required: false }
computation: ../../../crates/bench/benches/encode.rs
executor:
  resource: ../../../crates/bench/benches/encode.rs
  receipt: [benchmark, areas, iterations, payload_bytes, strategies]
attester:
  resource: ../../../scripts/bench-attest.ts
generated: { by: oh-my-pi/deepseek-v4.1-flash, at: 2026-09-22T00:00:00Z }
stale_after: 2026-12-22T00:00:00Z
sources:
  - id: baseline
    resource: ../../../scripts/baseline/bench-encode.json
    title: Committed benchmark baseline
    author: process:bench-baseline
    last_modified: 2026-09-22T00:00:00Z
---

# Computation

Run the benchmark harness:

    cargo bench -q -p sgss-bench --bench encode

The harness encodes a synthetic payload of 256 areas and reports, per encoding
strategy, an exact allocation count over 200 calls and a median/p95 wall-clock
time. `areas` and `iterations` are the only bindable parameters.

# What the number means

* `allocations` is deterministic and machine-independent. It is the metric the
  gate enforces, compared against
  [the committed baseline](../../../scripts/baseline/bench-encode.json).
* `median_ns` and `p95_ns` are wall-clock evidence for the design decision. On
  an unpinned machine they carry a noise floor, so the gate only rejects a gross
  regression here.

# Attestation

`scripts/bench-attest.ts` runs the harness three times, keeps the minimum median
per strategy and the maximum allocation count, and fails when a strategy
allocates more than its baseline or times beyond the baseline's threshold. The
attester never writes the baseline it checks against; regeneration is a separate
reviewed change through `scripts/bench-baseline.ts`.

# Limits

* The payload is synthetic. It mirrors the served shape but carries no claim
  about real encounter data.
* One machine, one toolchain. The baseline is machine-local and goes stale when
  either changes; `stale_after` is set accordingly.
* The timing threshold cannot detect a regression below roughly 25% on this
  hardware. The allocation metric has no such limit.

# Testability

Both metrics are read from a single JSON receipt on stdout, so the attestation
is a pure comparison and can be re-run by a reviewer at any commit.
