---
name: performance-budget
description: Set a metric and threshold before optimizing, prototype the irreversible decision, and attach the measurement. Use when a requirement touches a hot path, when a performance claim is made, or when a design decision forecloses optimization.
---

# Performance work

Design-stage requirement: performance-hostile design cannot be optimized without rewrite; performance-friendly merely allows good performance.

## Before any work

1. Name metric + threshold: throughput, p95 latency, allocations/op, bytes moved, peak memory, cost. A mean is not a tail. "Make it fast" is not a requirement.
2. Add a row to `docs/knowledge/architecture/performance-budget.md`: component, metric, threshold, measurement tier.
3. Check the foreclosure list. Change closes an optimization the design was keeping available → say so and get it recorded, or choose a different design.

## Two levers only

Make hot code faster, or run it less often. Second preferred — usually a different algorithm, not a better implementation of the same one.

## Deciding without a measurement

A design cannot be run. Reason from mechanism, not numbers: indirection count, memory-access order, allocation count, bytes moved, synchronizations/op. State mechanism; label conclusion a prediction.

Prediction becomes a claim only with a measurement. NEVER present a predicted gain as measured fact. NEVER refuse a decision for want of a benchmark that cannot exist yet.

Irreversible decision → back with best available evidence: measurement from a similar component, micro-benchmark model of the exact question, or purpose-built prototype keeping low-level shape while dropping corner cases. Record model, numbers, limits as `type: Prototype Result` concept.

Difference under ~10% from a model is a wash. Decide on other grounds; say which.

## Measuring

- Production-equivalent code, optimizations on, debug info on, pinned environment, enough samples.
- Micro-benchmark constructs its own context → re-validate end-to-end before the claim survives.
- Report tier: micro-benchmark, profile, end-to-end.
- Warm every variant before timing any. Cold process charges whichever runs first for page faults + allocator growth — artefact, not property. This project's own prototype was initially misled by exactly that.
- Prefer deterministic metric: allocation counts, bytes moved, query counts are exact + machine-independent. Wall-clock time on unpinned hardware has a noise floor, cannot gate a small regression. Gate deterministic metric; let timing inform.

## Attesting

Wire measurement as `type: Attested Computation` concept with deterministic attester; commit baseline. Prove gate works: introduce deliberate regression, watch attester fail, revert.

## Implementation defaults (apply without a baseline)

No avoidable copy, allocation, computation. No work whose result is discarded. Hoist loop-invariant work. Batch + amortize instead of synchronizing per item. Traverse memory in address order. Keep hot function bodies small + optimizer-visible. Keep error handling cheap on the no-error path. NEVER write deliberately inefficient code, justified as avoiding premature optimization — that is pessimization, a defect.

## Priority

Performance never wins a tie against correctness, memory safety, thread safety.
