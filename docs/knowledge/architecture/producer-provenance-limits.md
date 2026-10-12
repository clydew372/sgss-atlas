---
type: Domain Note
title: Producer provenance limits
description: Distinguish dataset conformance from factual source verification and scope historical schema-v4 origin findings.
tags: [provenance, producer, limits, history]
status: draft
generated: { by: oh-my-pi/openai-codex-gpt-6.1-sol, at: 2026-10-12T00:00:00Z }
sources:
  - id: producer-origin-audit
    resource: "scope: historical schema-v4 extraction artifacts, source, and producer domain model in the sibling sgss-data repository; findings recorded in Atlas's dataset-ingestion-and-area-serving concept before this documentation refactor"
    title: Historical postgame-region and item-gate origin review
  - id: producer-attester
    resource: "scope: producer-owned schema parser and conformance attester in ../sgss-data/crates/dataset"
    title: Dataset conformance boundary
  - id: importer
    resource: ../../../crates/api/src/importer.rs
    title: Atlas validation and provenance-preserving projection
---

# What conformance proves

Atlas invokes the producer's supported parser and full-document attester before
writing its projection. Conformance checks schema, provenance coverage, and
cross-record invariants; it does not independently prove that every cited span
semantically yields its final derived value.[^producer-attester]

Consumer equality proves preservation of producer output, not the truth of
that output. Atlas does not repair source origins or rewrite ROM-derived values
to agree with a shipped guide. [Dataset Ingestion and Area Serving](dataset-ingestion-and-area-serving.md)
owns the current import and HTTP contract.[^importer]

# Historical findings, not current-schema assertions

A domain review of **historical schema-v4 artifacts** recorded two
producer-owned source limitations. These observations are retained for provenance
and history; they do not establish defects or counts in current schema-v11
retail data.[^producer-origin-audit]

* Each retail artifact had 13 `postgame` areas whose region was normalized from
  the shipped document's accessibility order, while `areas.region` provenance
  named only the ARM9 map-header record. Route 28, area 32, was one example:
  region `postgame` cited ARM9 member 0, offset 1,011,424, length 24.
* `item_acquisitions` is outside Atlas's stored projection. Its `gate`
  provenance cited an ARM9 area header even though the unknown gate's raw flag
  came from an event-file appearance flag. Each retail artifact had 272
  affected acquisitions; `item:6:4:140` reported raw flag 16,338 at event
  archive `a/0/3/2`, member 4, offset 140 (flag byte at +8), but cited ARM9
  member 0, offset 1,010,800, length 24.

These are a retained review record, not findings reproduced during this
refactor. Producer-source corrections and regenerated artifacts are required
before treating affected fields as semantically source-verified; successful
attestation and consumer equality alone do not provide that proof. Reassessing
current producer data belongs in `sgss-data`, with the concrete artifact
identity and source offsets recorded there.

[^producer-origin-audit]: Historical schema-v4 source-origin review, relocated without a new extraction claim.
[^producer-attester]: Producer-owned conformance parser and attester.
[^importer]: Atlas importer validation and projection implementation.
