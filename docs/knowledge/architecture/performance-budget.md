---
type: Performance Budget
title: Performance Budget
description: The metric, threshold, and evidence status for each measured hot path.
tags: [architecture, performance, budget]
status: draft
generated: { by: oh-my-pi/openai-codex-gpt-6-luna, at: 2026-09-24T00:00:00Z }
metric: area-list encoding allocations and area/location-detail HTTP p95 latency
threshold: area-list encoding 0 heap allocations after warm-up; area and canonical page detail p95 <= 150 ms under documented local measurements
sources:
  - id: pikus-ch12
    resource: "scope: authoring-workstation book library; outside this repository at /mnt/data12/library/books/reference/Fedor G. Pikus - The art of writing efficient programs.pdf"
    title: "The Art of Writing Efficient Programs, Chapter 12: Design for Performance, pp.394-424"
---

# Hot paths

A hot path is a path whose cost is multiplied by user count or data size.
Everything else is cold and is designed for clarity.

| Component | Metric | Threshold | Tier | Status |
| --- | --- | --- | --- | --- |
| Area-list response encoding | Heap allocations per response, over 200 calls | 0 after warm-up | Micro-benchmark, attested | Measured |
| Area-list response encoding | Median encode time, 256 areas | <= 40 µs | Micro-benchmark, attested | Measured |
| Area-detail query | p95 end-to-end HTTP latency, including JSON parsing | <= 150 ms | `bun run bench:areas`, nearest-rank p95 after 10 warmups over 200 requests | v9 Sacred Gold zone 122: 8.48 ms, local development binary; deployment unmeasured |
| Canonical page detail | p95 end-to-end HTTP latency, full response parsed | <= 150 ms | 10 warmups, nearest-rank p95 over 200 local requests on a populated current-schema database | v9 Sacred Gold cave page 295251/revision 4554313: 42.20 ms, 212,896 bytes; local development binary |

# Rules

* Every performance statement names its metric and threshold before the work
  starts. "Make it fast" is not a requirement.
* A mean is not a tail: user-facing latency is stated as p95.
* Two levers only: make hot code faster, or run it less often. The second is
  preferred because it usually means a different algorithm.
* A predicted gain is a prediction until a measurement exists. A measurement
  names its tier: micro-benchmark, profile, or end-to-end.
* A difference under about 10% from a model is a wash; decide on other grounds.
* Performance never wins a tie against correctness, memory safety, or thread
  safety.

# Enforcement

The encoding thresholds are enforced by
[the encoding attestation](../computations/bench-encode-attestation.md) through
`scripts/bench-attest.ts`, which runs in the gate. Area-detail p95 is measured
and threshold-checked by the [area API attestation](../computations/bench-area-api-attestation.md)
through `scripts/bench-area-api.ts`.

For the area-detail measurement, set `SGSS_DATASET_ID`, `SGSS_HACK`, and
`SGSS_AREA_ID` for a populated disposable dataset and run `bun run bench:areas`.
The script warms the endpoint, makes sequential requests, parses each response,
and reports nearest-rank p95. `SGSS_API_URL`, `SGSS_BENCH_WARMUPS`, and
`SGSS_BENCH_SAMPLES` override the local URL and sample counts. The default
threshold is the table's 150 ms. The recorded workstation receipt does not claim
deployment-target latency.

The canonical page-detail threshold is checked against a complete page response,
including JSON parsing, with the revision read from the dataset's live location
index. Every zone member remains in the response; failure is not addressed by
dropping memberships, caching, or weakening location naming evidence.

# Testability

Every threshold above names a command that produces its number, and the
attested rows carry a receipt shape so the number cannot be improvised. A
threshold without a producing command is not a budget; it is removed from this
table.
