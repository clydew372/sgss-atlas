---
type: Architecture
title: Foreclosure List
description: What the chosen design gives up, and the mechanism that detects the foreclosure.
tags: [architecture, performance, review]
status: draft
generated: { by: oh-my-pi/openai-codex-gpt-6-luna, at: 2026-10-12T00:00:00Z }
---

# Why this exists

A design cannot be optimized; it can only be performance-hostile or
performance-friendly. This list records the optimizations the current design
deliberately keeps available, and the ones it gives up. A foreclosure without a
recorded reason is a review finding.

# Kept available

| Optimization | What preserves it |
| --- | --- |
| Bulk query instead of per-row | Area and page detail use joined/set-based queries; handlers do not query inside slot/member loops |
| Index-only scans | Endpoints ask for what they need; no endpoint publishes a row count or a total ordering that clients could come to depend on |
| Batch import writes | The importer uses bounded `QueryBuilder` batches inside one transaction; the hot-path rule forbids a database call in a record loop |
| Serving precomputed geometry | Overworld region outlines and map tiles are generated offline (`tools/overworld-map/`) and served as static files; no request computes geometry |

# Given up, with reason

| Optimization | Foreclosed by | Reason |
| --- | --- | --- |
| Whole-database in-memory caching | Serving from PostgreSQL as the single source of truth | Correctness and one source of truth outrank a cache the project cannot yet measure a need for |
| Player-selected historical datasets in the browser | Automatically using the publication pointer per hack | User requests one current publication without version controls; history remains available through explicit scoped API identities |
| Machine-independent overworld tile bytes | Rasterizing on the GPU ([d22](../decisions/d22-purpose-built-gl-renderer-vs-blender-eevee.md)) | The EEVEE renderer was already GPU-dependent; the manifest records GL renderer and driver, and one machine rebuilds byte-identically. A deterministic CPU rasterizer is possible but not needed for a 60 s budget |

# Detection

Each kept optimization has an appropriate evidence path: repository-layer
constraints prohibit a database call inside record loops, and the
[encoding attestation](../computations/bench-encode-attestation.md) checks
benchmark-local buffer allocations. The latter measures the benchmark harness,
not the production HTTP serializer. Given-up choices are re-examined at each
drift audit.

# Testability

The kept query and geometry paths can be reviewed in code; the encoding
allocation invariant is automatically checked by the benchmark attester. These
checks do not establish end-to-end HTTP response allocation behavior.
