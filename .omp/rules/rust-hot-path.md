---
description: Hot-path constraints for Rust code on the request and extraction paths.
globs: ["crates/**/*.rs"]
---

# Hot-path constraints

A hot path is a path whose cost is multiplied by user count or data size. The
budget and its thresholds are in
`docs/knowledge/architecture/performance-budget.md`; what follows is what the
code must not do.

## Banned shapes

- **A database call inside a loop.** Ask for the whole set in one query, or pass
  an intent-rich query description to the repository layer. This is the single
  most common way a design forecloses its own optimization.
- **A string-built SQL statement.** `format!("SELECT … {value}")` is both an
  injection surface and a statement the database cannot cache. Use bind
  parameters, always.
- **A per-record allocation on a response path.** Forward the JSON document
  PostgreSQL assembles; do not decode rows into structs only to encode them again.
- **Per-element dynamic dispatch where a uniform rule exists**, and node-per-element
  traversal where a contiguous pass would do.
- **Work whose result is discarded**, loop-invariant computation inside the loop,
  and element-wise copies where a bulk move applies.
- **A pessimization justified as "avoiding premature optimization."** Writing
  deliberately slow code is a defect, not caution.

## Enforcement

These shapes are enforced at review by `.omp/agents/domain-reviewer.md`, which
checks them on any change touching the request or extraction paths.

## Optimization is its own work item

Baseline first, a named hot path, and evidence attached. Never a silent part of
a feature change. A predicted gain is a prediction until a measurement exists,
and a measurement names its tier.
