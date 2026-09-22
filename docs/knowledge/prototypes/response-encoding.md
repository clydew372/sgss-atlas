---
type: Prototype Result
title: Response Encoding
description: Measured comparison of three ways to assemble the area payload, which settled an expensive-to-reverse interface decision.
tags: [prototype, performance, hot-path]
status: draft
generated: { by: oh-my-pi/deepseek-v4.1-flash, at: 2026-09-22T00:00:00Z }
sources:
  - id: harness
    resource: ../../../crates/bench/benches/encode.rs
    title: Encoding benchmark harness
  - id: attestation
    resource: /computations/bench-encode-attestation.md
    title: Encoding attestation
---

# Question

How should the API assemble the JSON body for a list of areas? Three candidates:

* **A — whole string:** `serde_json::to_string` per response, one `String`
  allocated and dropped per call.
* **B — reused buffer:** `serde_json::to_writer` into a caller-owned `Vec<u8>`
  that is cleared and reused.
* **C — per record:** serialize each area separately and concatenate, the shape
  a per-record loop produces when written without thinking about allocation.

The decision is expensive to reverse because the encoder sits behind every
endpoint and its signature determines whether callers can stream.

# Numbers

256 areas, 6 encounter slots each, 57,775-byte payload, 200 timed calls,
200 counted calls, minimum of 3 runs, release profile, x86-64.

| Strategy | Allocations / 200 calls | Median | p95 |
| --- | ---: | ---: | ---: |
| A — whole string | 200 | 32,274 ns | 33,835 ns |
| B — reused buffer | **0** | 32,007 ns | 33,333 ns |
| C — per record | 51,400 | 41,428 ns | 44,719 ns |

# Conclusion

* **C is rejected on measurement.** It is reproducibly ~28% slower across every
  run and allocates 257 times per response. The effect is real, not noise.
* **A and B are a wash on time** (ratio 1.008, inside the ~10% band where
  differences are decided on other grounds). The first measurement suggested A
  was twice as slow; that was a cold-process artefact, and the harness now warms
  every strategy before timing any of them.
* **B is chosen on the other ground:** allocations are bounded and reusable.
  Under concurrency A holds one full response string per in-flight request,
  while B holds one buffer per worker. B also makes the allocation count an
  exact, machine-independent invariant the gate can enforce, which A cannot
  offer.

# Limits

* Synthetic payload; the real area list may be smaller or larger, and the
  crossing point where A's per-call allocation stops being free is not
  established.
* Single machine, unpinned CPU frequency. The timing column is evidence for
  this decision only, not a portable benchmark.
* The benchmark measures encoding alone. It excludes the database read, the
  network, and the browser, so it says nothing about end-to-end latency.

# Testability

The chosen strategy's invariant is enforced by
[the encoding attestation](../computations/bench-encode-attestation.md): a
deliberate one-allocation-per-call regression was introduced during Phase 0 and
the attester failed, reporting `200 allocations exceeds baseline 0`, while the
timing column reported the regression as `ok`.
