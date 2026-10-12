---
type: Prototype Result
title: Response Encoding
description: Measured comparison of three ways to assemble the area-list payload; the result informed the response hot-path design.
tags: [prototype, performance, encoding]
status: draft
generated: { by: oh-my-pi/openai-codex-gpt-6-luna, at: 2026-10-12T00:00:00Z }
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

The benchmark is a standalone prototype in `crates/bench`; it is not wired to
the API handler. Its interface therefore documents a benchmark choice, not the
production response-encoding path.

# Numbers

256 areas, 6 encounter slots each, 57,775-byte payload, 200 timed calls,
200 counted calls, minimum of 3 runs, release profile, x86-64.

| Strategy | Allocations / 200 calls | Median | p95 |
| --- | ---: | ---: | ---: |
| A — whole string | 200 | 32,274 ns | 33,835 ns |
| B — reused buffer | **0** | 32,007 ns | 33,333 ns |
| C — per record | 51,400 | 41,428 ns | 44,719 ns |

# Conclusion

* **C is rejected within this benchmark.** In its measured synthetic setup it
  is about 28% slower and allocates 257 times per response. These figures
  describe this harness and payload only.
* **A and B are a wash on measured time** (ratio 1.008, inside the ~10% band
  where differences are decided on other grounds). The first measurement
  suggested A was twice as slow; that was a cold-process artefact, and the
  harness now warms every strategy before timing any of them.
* **B is selected for the benchmark's allocation property:** the caller-owned
  buffer has zero measured allocations after warm-up, an exact invariant the
  attester can enforce. This does not establish that the HTTP route uses B or
  has zero response-encoding allocations.

# Limits

* Synthetic payload; the real area list may be smaller or larger, and the
  crossing point where A's per-call allocation stops being free is not
  established.
* Single machine, unpinned CPU frequency. The timing column is evidence for
  this decision only, not a portable benchmark.
* The benchmark measures encoding alone. It excludes the database read, the
  network, and the browser, so it says nothing about end-to-end latency.

# Testability

The attestation reads one JSON receipt and checks benchmark output against its
baseline. It demonstrates that the measured buffer strategy violates the
allocation threshold if an allocation-per-call regression is introduced; it
does not attest the production HTTP serializer.
