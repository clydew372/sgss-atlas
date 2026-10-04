---
type: Requirement
title: R-02 Area Encounter Data Vertical Slice
description: Atlas validates producer-attested datasets, publishes the area/encounter projection, and compares the two published hacks in one browser table.
tags: [requirement, data, api, accessibility]
status: draft
generated: { by: oh-my-pi/openai-codex-gpt-6-luna, at: 2026-10-03T00:00:00Z }
sources:
  - id: user-requirement
    resource: "scope: implementation requirement in the current Atlas development session; outside this repository"
    title: First real Atlas data vertical slice
    author: human:clydew372
  - id: producer-schema
    resource: "scope: current schema model and conformance implementation in the sibling sgss-data repository"
    title: Producer-supported dataset schema, versions, and consumer expectations
    author: human:clydew372
---

# Requirement

Atlas MUST accept a dataset only after the producer's supported parser and
full-document conformance attester accept it. A successful import atomically
stores the area/encounter projection and publishes that dataset for its hack.
The browser MUST use the published Sacred Gold and Storm Silver datasets
automatically and offer one flat Area selector containing eligible canonical
pages plus exact raw-zone fallbacks for non-mapped slot-bearing areas. Selecting
a page presents all declared membership in one unified encounter table with one
table-wide header and footer and one horizontal scroll region. Internal sections
preserve source floor/range/member identity. For each floor, normal encounters
precede swarm/sound rows using existing method dividers, without additional
Normal/Sound/Swarm encounter headers. Method facts and slots remain independent.
Verified, consecutive named floors may share an internal
range section only when every published display fact matches; different member
data is never pooled. Encounter facts remain faithful to their published
meaning. Origins remain available through the scoped API. ROM extraction and
schema ownership remain with `sgss-data`. This display contract makes no API or
persistence change.

The [ingestion and serving architecture](../architecture/dataset-ingestion-and-area-serving.md)
defines the authoritative import, persistence, HTTP, and display contracts.
The [area encounter model](../models/area-encounters.md) records the behavioral
partitions and transitions used to derive verification.

# Oracle

The producer's supported parser and full-document attester are the acceptance
oracle. For Atlas behavior, compare persisted and served values field by field
with the producer document, including provenance; this proves faithful
consumption, not semantic correctness of every producer source span. Database
state before and after a rejected import establishes atomicity. HTTP status and
JSON establish API behavior; the running browser establishes user-visible and
accessible behavior. Known producer-origin limits and current measurement
limits are recorded in the architecture and linked attestations.

# Acceptance

| ID | Observable obligation | Evidence |
| --- | --- | --- |
| AC-1 | Malformed, unsupported, or nonconforming complete documents are rejected before any database change, including errors in unprojected producer families. | Producer fixtures and complete retail documents; compare disposable database state before and after rejection. |
| AC-2 | Imported identities and projected facts remain dataset-scoped, preserve source values and provenance, and coexist across distinct schema-version identities. | Query imported fixtures and retail data; compare a populated projection with its source document. |
| AC-3 | Re-import replaces the same identity's projection without duplicates; importing a distinct identity preserves existing datasets. | Repeat and cross-identity import against an isolated PostgreSQL database. |
| AC-4 | Publication changes atomically on successful import, preserves history, and never guesses among ambiguous historical identities. | Import success/rollback, history, and migration cases. |
| AC-5 | Dataset, area, and canonical-location routes require explicit identity scope, return deliberate JSON 400/404 responses, and do not fall through to static HTML. | Exercise route boundary cases against the running API. |
| AC-6 | Missing publication/page/member/table, published-empty data, zero-share slots, failures, retries, and late responses retain distinct behavior; retry refreshes publication and index, and stale responses cannot replace the current selection. | API fixtures and running-browser state transitions. |
| AC-7 | The browser uses the published pair, offers one flat Area selector of eligible canonical pages and raw non-mapped slot-bearing fallbacks, presents all membership in one unified location table with one header/footer and horizontal scroll region, consolidates only exact-identical consecutive floor tables into internal range sections with explicit coverage, separates normal from swarm/sound encounters per floor, and preserves encounter facts without cross-zone rate or provenance merging. A table-wide time header is present whenever any split-time rate is unequal or missing. | Compare choices and rendered facts with both scoped APIs; inspect internal floor coverage, per-floor methods, rates, source formatting, feedback states, and keyboard behavior on the running surface. |
| AC-8 | Atlas has no competing ROM extraction/schema owner; imports use the sibling `sgss-data` producer. | Workspace and command review. |
| AC-9 | Area and canonical page detail query counts are bounded independently of slot count and the documented local p95 budgets hold. | Query instrumentation and the [area API attestation](../computations/bench-area-api-attestation.md). |

# Correctness boundaries

* Rates are integer basis points representing published slot shares, not
  encounter frequency. Never normalize partial overlays or add shares across
  hacks.
* Missing cells, published zero, absent tables, and published empty tables are
  distinct. No absence implies in-game unavailability.
* Merge paired display rows only when all published row facts match. Never
  merge across differing methods, exact time values, species/forms, presence,
  rates, or complete level sets.
* For an existing split-time row, merge Morning/Day/Night only when all three
  cells are present and have exactly equal integer shares. Render equal zero as
  `0%`; do not reclassify `all` or unknown time values.
* Keep producer facts and provenance scoped to their dataset. A shared display
  row is presentation, not shared source provenance. Do not add inferred facts,
  coordinates, completeness flags, or extraction counts.
* Consolidate only verified numeric floor sections with nonempty, completely
  inspected tables. Match full per-member paired charts, dataset presence,
  source states and table format; retain every original section/zone identity
  inside the unified table. Never bridge missing floors or hide a species,
  overlay, rate, level, form or time difference to reproduce a vanilla range.
* The optional API region filter remains available; the browser does not send
  it or group selector options by region.

# Scope

The served slice excludes geographic artwork, items, events, evolutions,
trainers, tutors, breeding, occurrence identity, and appearance-flag changes.
The presentation follows each location's pinned Bulbapedia HeartGold/SoulSilver
Catch table forms, not one global Route 31 style. Match header/border/footer
palettes, section-specific themes, method-divider colors and source-backed
walking location labels/icons. Named floor labels describe actual displayed
coverage, not the internal walking method. Preserve the source's per-location
palette and icons, while using one unified table frame and one table-wide time
header whenever any split-time rate is unequal or missing. Equal, present
Morning/Day/Night shares may still occupy one spanning rate cell; missing or
unequal cells remain explicit. Do not pool method slots or source identities.
Encounter facts and HG/SS availability are not derived from the wiki. Bulbapedia
tables, including Celestial Tower, are layout references only, not SGSS factual
oracles. Producer-unbound subareas do not acquire new identities from table
styling; a page-level combined zone uses the article default, not a guessed
subarea.
