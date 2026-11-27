---
type: Prototype Result
title: Response Encoding
description: Historical comparison of three ways to assemble a synthetic area-list payload; the harness is retired and the response path no longer serializes in Rust.
tags: [prototype, performance, encoding]
status: deprecated
generated: { by: oh-my-pi/anthropic-claude-opus-5-5, at: 2026-11-27T00:00:00Z }
sources:
  - id: harness
    resource: "scope: git history; crates/bench/benches/encode.rs before its retirement"
    title: Encoding benchmark harness
  - id: retirement
    resource: ../decisions/d23-real-path-evidence-vs-synthetic-benchmark.md
    title: Real-path evidence over a synthetic benchmark
---

Retired by [d23](../decisions/d23-real-path-evidence-vs-synthetic-benchmark.md).
Every data route now forwards a JSON document assembled by PostgreSQL, so none
of these Rust encoding strategies is on the response path. The record below is
kept for its method and numbers.

# Question

How should the API assemble the JSON body for a list of areas? Three candidates:

* **A — whole string:** `serde_json::to_string` per response, one `String`
  allocated and dropped per call.
* **B — reused buffer:** `serde_json::to_writer` into a caller-owned `Vec<u8>`
  that is cleared and reused.
* **C — per record:** serialize each area separately and concatenate, the shape
  a per-record loop produces when written without thinking about allocation.

The benchmark was a standalone prototype in `crates/bench`, never wired to the
API handler, and was retired by
[d23](../decisions/d23-real-path-evidence-vs-synthetic-benchmark.md). These
numbers document a benchmark choice, not the production response path, where
handlers now forward JSON text built by PostgreSQL.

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

While it ran, an attester checked the harness's JSON receipt against a committed
baseline and failed on an injected allocation-per-call regression. It never
attested the production HTTP serializer.
