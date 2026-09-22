---
name: test-design
description: Derive test obligations from a model before implementing, so tests come from the requirement rather than from the code. Use for any behavior change, before writing the implementation.
---

# Designing tests

Sequence mandatory, steps minutes apart: criterion → oracle → obligations → implement → execute → compare → classify. Skipping a step = failure. No separate testing phase.

## 1. Criterion and oracle

Acceptance criteria from the requirement concept. Criterion without oracle → stop, fix the requirement: `.omp/skills/requirement-elicitation/SKILL.md`.

## 2. Pick the model that fits the change

|Change shape|Model|Yields|
|---|---|---|
|Branching logic|Flowgraph|C1 statement + C2 branch coverage of changed units|
|Stateful behaviour|State graph|Zero-switch, one-switch, transition pairs that matter|
|Data lifecycle|Data-flow annotation|Definition-use pairs; anomalous use-before-define and use-after-kill|
|Ranges and formats|Domain partition|Interior, on-point, off-point, extremes, closure rule|
|Rule-heavy behaviour|Decision table|One row per rule combination; impossible rows named|
|Text or binary format|Grammar|Valid, boundary, malformed productions|

Record model as concept under `docs/knowledge/models/` when > a paragraph of reasoning. Review before coding: unreachable states, dead code, uncovered definition-use pairs, domain gaps and overlaps, contradictory rules, interface ranges that do not line up.

## 3. Obligations

Write list before implementing. Minimum for new or changed units: C1 + C2 plus the transition, def-use, boundary obligations the model selects.

Sensitization is part of the obligation: state what makes the outcome change. A branch executed but whose result is discarded is testing blindness, not coverage.

## 4. Boundaries across interfaces

Producer output range MUST span consumer expected input domain. Gaps, incompatible closures, undocumented conversions are defects even when each side passes alone. Check both sides of every unit change.

## 5. Coverage

Coverage is a design diagnostic: which obligations were never exercised. NEVER a completion item, NEVER a CI gate, NEVER a percentage in a status report. Statement, branch, instruction, memory coverage measure different things, not totally ordered.

## 6. What earns a permanent test

A test stays only where a plausible bug would fail it. Assert observable behavior, boundaries, invariants, transitions, precedence, real errors — NEVER wiring, field copies, defaults, mock echoes, source text. See `.omp/rules/no-tautological-tests.md`.

## 7. Static is necessary, not sufficient

A green gate cannot decide boundaries, aliases, dynamic dispatch, feasible paths, concurrency. Execution cannot prove unexercised code. Name the surface actually exercised: real, container, mocked.

## 8. Classify what escaped

File every escaped defect under a class from `docs/knowledge/workflow/defect-taxonomy.md`; use the classification to weight the next change's obligations.
