---
type: Performance Budget
title: Performance Budget
description: The metric, threshold, measurement command and recorded evidence for each hot path.
status: draft
generated: { by: oh-my-pi/anthropic-claude-opus-5-5, at: 2026-11-27T00:00:00Z }
metric: area/location-detail HTTP p95 latency
threshold: "area detail p95 <= 150 ms is repeatably checked; canonical page detail has a 150 ms local target without a repeatable check"
stale_after: 2026-12-24T00:00:00Z
sources:
  - { id: bench, resource: ../../../scripts/bench-area-api.ts }
  - { id: pikus, resource: "scope: workstation library; Pikus, The Art of Writing Efficient Programs, ch. 12" }
---

# Hot paths

A hot path's cost multiplies with users or data; everything else is designed
for clarity.

| Component | Metric | Threshold | Recorded evidence |
| --- | --- | --- | --- |
| Area detail | p95 end-to-end HTTP incl. JSON parse | ≤ 150 ms, checked by `bun run bench:areas` | 8.48 ms, schema-v9 Sacred Gold zone 122, 2026-10-04 |
| Canonical page detail | p95 end-to-end HTTP, full parse | 150 ms target, no repeatable check | 42.20 ms, cave page 295251 rev 4554313, 212,896 bytes, one-off |
| Map rebuild | Wall time, both ROMs to manifest (i5-13600K, RTX 4070) | ≤ 60 s | 20.40 s on 2026-10-12 (render 6.6 s, tiles 11.2 s) |
| Tile delivery | Tile size and pyramid level requested | 256×256; whole-map views use reduced levels | 1440×900 whole map: 12 zoom-3 tiles; 320 px: zoom 1; 400%: zoom 7 |

All evidence is from a local development binary and PostgreSQL on one
workstation with sequential requests; schema-v10/v11 data, concurrency and
deployment latency are unmeasured.

# Measuring area detail

Run the API against a disposable database holding an attested dataset, set
`SGSS_DATASET_ID`, `SGSS_HACK` and `SGSS_AREA_ID` (optionally `SGSS_API_URL`,
`SGSS_BENCH_WARMUPS`, `SGSS_BENCH_SAMPLES`), then run `bun run bench:areas`.
The script rejects errors and areas with no slots, warms up (default 10), times
sequential requests through JSON parsing (default 200), prints a receipt with
nearest-rank p95, and exits non-zero above 150 ms. It needs a running API, so it
is run on demand, not in the commit gate. Re-measure when the record goes stale.

# Rules

* State the metric and threshold before the work. User-facing latency is p95.
* Prefer running hot code less often over making it faster.
* A prediction is not a measurement; name the tier (micro, profile, end-to-end).
* Under about 10% difference is a wash; decide on other grounds.
* Performance never beats correctness, memory safety or thread safety.

A synthetic Rust encoding benchmark once gated commits on allocation counts. It
measured code no longer on the response path (handlers forward PostgreSQL's
JSON) and was retired by [d23](../decisions/d23-real-path-evidence-vs-synthetic-benchmark.md).
