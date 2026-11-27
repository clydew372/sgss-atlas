---
type: Architecture
title: Foreclosure List
description: What the chosen design gives up, and the mechanism that detects the foreclosure.
tags: [architecture, performance, review]
status: draft
generated: { by: oh-my-pi/openai-codex-gpt-6.1-sol, at: 2026-10-12T00:00:00Z }
sources:
  - id: serving
    resource: dataset-ingestion-and-area-serving.md
    title: Query projections and publication ownership
  - id: importer
    resource: ../../../crates/api/src/importer.rs
    title: Set-based transactional import statements
  - id: map
    resource: overworld-map.md
    title: Offline geometry and tile generation
  - id: hot-path
    resource: ../../../.omp/rules/rust-hot-path.md
    title: Reviewed query and allocation restrictions
---

# Why this exists

A design cannot be optimized; it can only be performance-hostile or
performance-friendly. This list records the optimizations the current design
deliberately keeps available, and the ones it gives up. A foreclosure without a
recorded reason is a review finding.

# Kept available

| Optimization | What preserves it |
| --- | --- |
| Bulk query instead of per-row | Each data request is one statement; area detail, the location index and page detail build their JSON document in PostgreSQL with set-based subqueries and forward it unchanged, and handlers never query inside slot/member loops |
| Index-only scans where the projection/index permits | Responses avoid incidental storage/layout promises; the explicit API contract, not observed database row order, owns any ordering guarantee |
| Batch import writes | The importer binds each dataset section once as JSONB and expands it with one set-based statement inside one transaction; the hot-path rule forbids a database call in a record loop |
| Serving precomputed geometry | Overworld region outlines and map tiles are generated offline (`tools/overworld-map/`) and served as static files; no request computes geometry |

# Given up, with reason

| Optimization | Foreclosed by | Reason |
| --- | --- | --- |
| Whole-database in-memory caching | Serving from PostgreSQL as the single source of truth | Correctness and one source of truth outrank a cache the project cannot yet measure a need for |
| Player-selected historical datasets in the browser | Automatically using the publication pointer per hack | User requests one current publication without version controls; history remains available through explicit scoped API identities |
| Machine-independent overworld tile bytes | Rasterizing on the GPU ([d22](../decisions/d22-purpose-built-gl-renderer-vs-blender-eevee.md)) | The EEVEE renderer was already GPU-dependent; the manifest records GL renderer and driver, and one machine rebuilds byte-identically. A deterministic CPU rasterizer is possible but not needed for a 60 s budget |

# Detection

Each kept optimization has an evidence path: review the serving and importer
implementation against the [hot-path rule](../../../.omp/rules/rust-hot-path.md).
That rule is guidance, not a static gate proving absence of calls in loops.
The [encoding attestation](../computations/bench-encode-attestation.md) checks
benchmark-local buffer allocations, not the production HTTP serializer.
Re-examine given-up choices at each drift audit; preserved opportunities are
not claims that the query planner selected a particular plan.

# Testability

The kept query and geometry paths can be reviewed in code; the encoding
allocation invariant is automatically checked by the benchmark attester. These
checks do not establish end-to-end HTTP response allocation behavior.
