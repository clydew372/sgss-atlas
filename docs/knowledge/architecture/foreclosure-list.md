---
type: Architecture
title: Foreclosure List
description: What the chosen design gives up, and the mechanism that detects the foreclosure.
tags: [architecture, performance, review]
status: draft
generated: { by: oh-my-pi/deepseek-v4.1-flash, at: 2026-09-22T00:00:00Z }
---

# Why this exists

A design cannot be optimized; it can only be performance-hostile or
performance-friendly. This list records the optimizations the current design
deliberately keeps available, and the ones it gives up. A foreclosure without a
recorded reason is a review finding.

# Kept available

| Optimization | What preserves it |
| --- | --- |
| Bulk query instead of per-row | The repository layer takes a query description, not a per-row call; handlers never loop over the database |
| Single-pass response encoding | The encoder writes into a caller-owned buffer, so a streaming writer can replace it without changing callers |
| Index-only scans | Endpoints ask for what they need; no endpoint publishes a row count or a total ordering that clients could come to depend on |
| Batch extraction | The pipeline is staged (read, parse, validate, publish), so stages can be parallelised without touching the parse logic |
| Serving precomputed geometry | Area geometry is a static artifact, not computed per request |

# Given up, with reason

| Optimization | Foreclosed by | Reason |
| --- | --- | --- |
| Whole-database in-memory caching | Serving from PostgreSQL as the single source of truth | Correctness and one source of truth outrank a cache the project cannot yet measure a need for |
| Zero-copy ROM parsing from a memory map | Reading the image into a `Vec<u8>` once | The image is read once per extraction, not per request; memory mapping buys nothing on a cold path |

# Detection

Each "kept available" row has a detector: the repository-layer rule fires on a
database call inside a loop (`.omp/rules/rust-hot-path.md`), the encoder's
allocation count is attested, and the "given up" rows are re-examined at each
drift audit.

# Testability

The foreclosures are checkable rather than remembered: the rule engine
interrupts the shapes that would close a kept-available optimization, and the
attested allocation count fails when the single-pass encoder is replaced by a
per-call allocation. Both run in the gate.
