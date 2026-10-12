---
type: Performance Budget
title: Performance Budget
description: The metric, threshold, and evidence status for each measured hot path.
tags: [architecture, performance, budget]
status: draft
generated: { by: oh-my-pi/openai-codex-gpt-6.1-sol, at: 2026-10-12T00:00:00Z }
metric: benchmark-local area-payload encoding allocations/time and area/location-detail HTTP p95 latency
threshold: "synthetic area-list benchmark: 0 allocations per 200 buffer-encoding calls after warm-up; area detail p95 <= 150 ms is repeatably attested; canonical page detail has a 150 ms local target without a repeatable attester"
sources:
  - id: pikus-ch12
    resource: "scope: authoring-workstation book library; outside this repository at /mnt/data12/library/books/reference/Fedor G. Pikus - The art of writing efficient programs.pdf"
    title: "The Art of Writing Efficient Programs, Chapter 12: Design for Performance, pp.394-424"
---

# Choose evidence

* **Synthetic encoder:** [prototype](../prototypes/response-encoding.md) owns
  comparative numbers; [encoding attestation](../computations/bench-encode-attestation.md)
  owns the fixed workload and baseline comparison.
* **Area HTTP latency:** [area attestation](../computations/bench-area-api-attestation.md)
  owns the runnable measurement and historical receipts.
* **Canonical-page latency:** use the target and limits below; no repeatable
  page-detail attester exists.
* **Map rebuild and delivery:** use [map assets](../workflow/overworld-map-assets.md)
  for rebuild commands and [map architecture](overworld-map.md) for raster and
  browser contracts. Recorded surface/rebuild evidence below is scoped to its run.

# Hot paths

A hot path is a path whose cost is multiplied by user count or data size.
Everything else is cold and is designed for clarity.

| Component | Metric | Threshold | Tier | Status |
| --- | --- | --- | --- | --- |
| Synthetic area-list payload encoder (`crates/bench`) | Heap allocations per 200 calls, over 200 counted calls | 0 after warm-up | Micro-benchmark, attested | Measured in benchmark only; not production HTTP allocation evidence |
| Synthetic area-list payload encoder (`crates/bench`) | Median encode time, 256 areas | <= 40 µs | Micro-benchmark, attested | Measured in benchmark only |
| Area-detail query | p95 end-to-end HTTP latency, including JSON parsing | <= 150 ms | `bun run bench:areas`, nearest-rank p95 after 10 warmups over 200 requests | Producer-schema-v9 Sacred Gold zone 122: 8.48 ms; local development binary; producer-schema-v10/v11 and deployment unmeasured |
| Canonical page detail | p95 end-to-end HTTP latency, full response parsed | 150 ms target; not repeatably attested | One-time local throwaway evaluation; no benchmark command or attester | Producer-schema-v9 Sacred Gold cave page 295251/revision 4554313: 42.20 ms, 212,896 bytes; producer-schema-v10/v11 and deployment unmeasured |
| Overworld map rebuild (`tools/overworld-map/build.py`) | End-to-end wall time, both ROMs to manifest, workstation (i5-13600K, RTX 4070) | <= 60 s | End-to-end, `/usr/bin/time` around the documented rebuild plus the builder's printed stage receipt | Crisp native rebuild: 20.40 s (2026-10-12; extract 1.8, convert 0.3, render 6.6, tiles/review 11.2, manifest 0.1); earlier EEVEE-parity GL 13.05 s and Blender 551.6 s are historical |
| Overworld tile delivery | Image dimensions and requested pyramid levels | 256×256 per tile; whole-map view requests reduced levels, never the native composite | Running browser network/DOM inspection and generated-asset inventory | 1440×900 whole map: 12 zoom-3 tiles; 320×740 whole map: zoom 1; 400% close-up: native zoom 7. All observed tiles 256×256; no composite image request |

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

The encoding thresholds apply to the synthetic benchmark in
[`Response Encoding`](../prototypes/response-encoding.md), not to the API
handler's `Json` response serialization. Its allocation count is checked by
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

The canonical page-detail 150 ms value is a target, not a repeatable attested
budget. A one-time producer-schema-v9 observation is recorded in the
[area API evidence](../computations/bench-area-api-attestation.md); no sanctioned
command currently measures this route. Producer-schema-v10/v11 and deployment
performance therefore remain unverified. The page query must still return every
zone member; latency is not improved by dropping memberships, caching, or
weakening location naming evidence.

# Testability

The encoding and area-detail thresholds name commands that produce their
numbers, and their attested rows carry receipt shapes so values cannot be
improvised. The canonical page-detail target lacks a repeatable computation and
must not be described as an attested budget until one exists.
