---
type: Attested Computation
title: Response Encoding Attestation
description: Sanctioned synthetic encoding measurement and baseline comparison; not an attestation of production HTTP serialization.
tags: [performance, attestation, hot-path]
status: draft
runtime: rust-bench
parameters: []
computation: ../../../crates/bench/benches/encode.rs
executor:
  resource: ../../../crates/bench/benches/encode.rs
  receipt: [benchmark, areas, iterations, payload_bytes, strategies]
attester:
  resource: ../../../scripts/bench-attest.ts
generated: { by: oh-my-pi/openai-codex-gpt-6.1-sol, at: 2026-10-12T00:00:00Z }
stale_after: 2026-12-22T00:00:00Z
sources:
  - id: baseline
    resource: ../../../scripts/baseline/bench-encode.json
    title: Committed benchmark baseline
    author: process:bench-baseline
    last_modified: 2026-09-22T00:00:00Z
  - id: harness
    resource: ../../../crates/bench/benches/encode.rs
    title: Fixed workload, warm-up, allocator counting, and receipt
  - id: comparator
    resource: ../../../scripts/bench-attest.ts
    title: Allocation upper bounds and median timing thresholds
---

# Computation

Run the benchmark harness:

    cargo bench -q -p sgss-bench --bench encode

The harness encodes a synthetic payload of 256 areas and reports, per encoding
strategy, an exact allocation count over 200 calls and a median/p95 wall-clock
time. `AREAS` and `ITERATIONS` are compiled constants, not CLI or environment
parameters. Run the committed workload unchanged; changing it or its baseline
is a separately reviewed computation change.

# What the number means

* `allocations` is an exact count observed by the benchmark's instrumented
  allocator over its fixed workload. The gate rejects counts above
  [the committed baseline](../../../scripts/baseline/bench-encode.json);
  it does not require equality for a strategy whose count decreases. Exact
  counting does not establish identical behavior across toolchains or prove
  zero allocations in the API's production serializer.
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

The harness emits a JSON receipt on stdout. The attester runs the harness and
compares its measurements with the committed baseline; it does not accept an
arbitrary receipt as a CLI argument or verify every reported field. Neither
structural OKF validation nor successful timing proves production-path behavior.
