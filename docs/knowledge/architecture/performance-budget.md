---
type: Performance Budget
title: Performance Budget
description: The metric, threshold, and measurement tier for each hot-path component.
tags: [architecture, performance, budget]
status: draft
generated: { by: oh-my-pi/deepseek-v4.1-flash, at: 2026-09-22T00:00:00Z }
metric: p95 response latency for the area-detail endpoint, and allocations per response
threshold: p95 <= 150 ms end-to-end on the deployment target; 0 heap allocations per response beyond the first call on a reused buffer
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
| Area list response encoding | Heap allocations per response, over 200 calls | 0 after warm-up | Micro-benchmark, attested | Measured |
| Area list response encoding | Median encode time, 256 areas | <= 40 µs | Micro-benchmark, attested | Measured |
| Area-detail query | p95 end-to-end latency | <= 150 ms | End-to-end, attested | Not yet measurable |
| Encounter search | p95 end-to-end latency | <= 200 ms | End-to-end, attested | Not yet measurable |
| Region map asset load | Transfer bytes for first paint | <= 400 kB compressed | End-to-end | Not yet measurable |
| Full ROM extraction | Wall time, one image | <= 60 s | End-to-end | Not yet measurable |
| Full ROM extraction | Peak resident memory | <= 1 GiB | End-to-end | Not yet measurable |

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
`scripts/bench-attest.ts`, which runs in the gate. Thresholds whose tier is
"not yet measurable" are promoted to attested computations in the work item
that first makes them measurable; until then they are recorded here so the
design does not foreclose them.

# Testability

Every threshold above names a command that produces its number, and the
attested rows carry a receipt shape so the number cannot be improvised. A
threshold without a producing command is not a budget; it is removed from this
table.
