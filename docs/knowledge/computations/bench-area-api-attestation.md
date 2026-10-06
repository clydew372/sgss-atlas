---
type: Attested Computation
title: Area Detail HTTP Attestation
description: The repeatable local measurement and threshold check for one populated area-detail response.
tags: [performance, attestation, api]
status: draft
runtime: bun-http
parameters:
  - { name: SGSS_DATASET_ID, type: uuid, required: true }
  - { name: SGSS_HACK, type: enum, required: true }
  - { name: SGSS_AREA_ID, type: integer, required: true }
  - { name: SGSS_API_URL, type: URL, required: false }
  - { name: SGSS_BENCH_WARMUPS, type: integer, required: false }
  - { name: SGSS_BENCH_SAMPLES, type: integer, required: false }
computation: ../../../scripts/bench-area-api.ts
executor:
  resource: ../../../scripts/bench-area-api.ts
  receipt: [metric, tier, endpoint, warmups, samples, percentile, p95_ms, threshold_ms, meets_budget]
attester:
  resource: ../../../scripts/bench-area-api.ts
generated: { by: oh-my-pi/openai-codex-gpt-6-luna, at: 2026-10-03T00:00:00Z }
stale_after: 2026-12-24T00:00:00Z
sources:
  - id: budget
    resource: ../architecture/performance-budget.md
    title: Area-detail p95 threshold and measurement tier
---

# Computation

Run the API against a disposable PostgreSQL database containing an attested
producer dataset, then set `SGSS_DATASET_ID`, `SGSS_HACK`, and `SGSS_AREA_ID`
and run `bun run bench:areas`. `SGSS_API_URL`, `SGSS_BENCH_WARMUPS`, and
`SGSS_BENCH_SAMPLES` override the local URL and sample counts.

The script rejects HTTP errors, invalid JSON, missing area/encounter fields, and
areas with no published slots. It performs the configured warmups, then measures
sequential HTTP requests through response JSON parsing. The reported percentile
is nearest-rank p95. The script exits unsuccessfully when the p95 exceeds 150 ms.

# Observed result

On 2026-10-04, Sacred Gold V1.05 producer-schema-v9 dataset
`13f6dfe7-9dca-4201-81cc-a41af0dd9b6e`, zone 122, measured 8.48 ms p95:
10 warmups, 200 sequential requests, JSON parsing included, `meets_budget: true`
against 150 ms. The API was a development binary at
`http://100.113.1.80:8080`, requested from the same workstation, backed by local
PostgreSQL 18 at `127.0.0.1:55432`. This is not remote-client/deployment latency.

The same process/database's complete cave-page endpoint
`/api/locations/295251?dataset_id=13f6dfe7-9dca-4201-81cc-a41af0dd9b6e&hack=sacred_gold&revision_id=4554313&fields=slots`
measured 42.20 ms nearest-rank p95 after 10 warmups over 200 sequential fetches.
Each sample consumed and parsed the full response, checking page identity and
all eight member areas. Response size was 212,896 bytes. This was a one-time
throwaway evaluation on the same producer-schema-v9 database, not an attested or
repeatable page-detail benchmark.

The source dataset for both observations predates producer schema v10; neither
measurement establishes producer-schema-v10/v11 or deployment performance. The
recorded page observation is evidence for the 150 ms target only on that local
workstation and dataset.

The original 2026-09-24 measurement used producer-schema-v3 data: local Storm
Silver V1.05, zone 60, 10 warmups, 200 requests, and a 5.27 ms p95 against the
150 ms threshold. It is historical and does not establish current
schema-version performance.

A historical run used the local Storm Silver V1.05 producer-schema-v4 dataset
`3899d473-8635-491a-aefd-5d6c84488d53`, zone 60, from a populated PostgreSQL
cluster. The receipt reported 10 warmups, 200 requests, a 1.91 ms p95, and
`meets_budget: true` against 150 ms. This is a workstation observation, not a
deployment-target result or a controlled comparison with the historical v3 run.

# Limits

The measurement is sequential, uses one area and one local database, and has no
concurrent load. It does not establish deployment latency or throughput. The
imported data remains producer-authored; this attestation measures only the HTTP
path and does not validate ROM extraction or agreement with shipped documents.
