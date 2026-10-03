---
type: Requirement
title: R-02 Area Encounter Data Vertical Slice
description: A consumer imports producer-attested schema-v4 datasets, selects a hack and area, and inspects published encounter facts and their sources.
tags: [requirement, data, api, accessibility]
status: draft
generated: { by: oh-my-pi/openai-codex-gpt-6-luna, at: 2026-09-24T00:00:00Z }
sources:
  - id: user-requirement
    resource: "scope: implementation requirement in the current Atlas development session; outside this repository"
    title: First real Atlas data vertical slice
    author: human:clydew372
  - id: producer-schema
    resource: "scope: schema-v4 contract and conformance implementation in the sibling sgss-data repository"
    title: Dataset schema v4, schema versions, and consumer expectations
    author: human:clydew372
---

# Statement

SGSS Atlas consumes complete schema-v4 dataset documents through
`sgss-data::model::Dataset::parse` and `sgss-data::conformance::attest`, then
atomically persists only the area/encounter serving projection and its
provenance in PostgreSQL. A browser user can select an explicit hack and dataset,
filter areas by region, and inspect a selected area's published encounter data in
compact Bulbapedia-formatted tables. Sources remain inspectable through the API,
not technical panels on the player-facing page. Atlas does not extract ROM facts
or reimplement the producer schema.

# Consumer boundary

The producer owns ROM extraction, the published schema, version-aware parsing,
and conformance. Atlas is a read-only consumer of that boundary. The database is
the serving source of truth; the browser reads facts only through Atlas HTTP
routes. Dataset identity includes schema version, producer name/version, hack,
hack version, ROM title, and game code. Area identity is scoped by dataset and
hack; neither the numeric zone id nor the display name is globally unique.

The HTTP consumer selects both `dataset_id` and `hack`. `GET /api/datasets`
provides selectable identities. `GET /api/areas?dataset_id=…&hack=…&region=…`
filters on the database. `GET /api/areas/{id}?dataset_id=…&hack=…&fields=slots`
returns area metadata and either the published encounter table or explicit
`null` when that dataset has no published table for the area. The latter is not
a claim that encounters are impossible in the game.

# Oracle

The oracle is the producer's current schema-v4 model and conformance attester,
not Atlas constants or assumptions about extraction counts. The guided producer
runbook exercises each retail image and attests the resulting complete document.
For imported facts, field-by-field equality with the source JSON is the consumer
oracle, including provenance. This proves faithful pass-through, not that each
producer origin semantically substantiates its derived field; current known
limitations are recorded in the ingestion architecture. PostgreSQL state before
and after a rejected import is the oracle for atomicity. HTTP status and JSON
body are the oracle for API errors.
A browser check on the running API is the oracle for the user flow and accessible
controls.

# Acceptance criteria

| # | Criterion | Check |
| --- | --- | --- |
| AC-1 | The import command accepts a complete v4 document only after producer version-aware parsing and full-document conformance attestation, including facts outside Atlas's projection. Malformed, unsupported-major (including genuine v3), or invalid documents leave database state unchanged. | Current complete v4 retail documents and producer fixtures; disposable-PostgreSQL before/after check; malformed, v3-major, provenance-invalid, and unprojected-v4-fact-invalid documents. |
| AC-2 | Import persists the v4 schema/producer/game identity plus the area/encounter serving projection, names, slot details, and source provenance. v3 and v4 identities coexist; facts from the two hacks remain separate even when area ids/names match. | Query imported synthetic and retail datasets; compare a populated area and provenance to its source JSON; verify both hack identities and schema-version separation. |
| AC-3 | Re-importing the same complete dataset replaces its scoped facts without duplicate accumulation; importing a distinct identity preserves both datasets. | Repeat exact import and compare identities and row contents; import second hack and verify first remains unchanged. |
| AC-4 | Dataset listing and area listing require explicit dataset and hack selection; optional region filters are applied by PostgreSQL. Detail requires `fields=slots`; rates remain integer basis points. | Actual HTTP requests; inspect region-filter query plan; assert exact JSON keys and basis-point values. |
| AC-5 | Malformed identifiers and query values return deliberate JSON 400 errors; unknown dataset/area identities return JSON 404 errors, never the static HTML fallback. | Exercise malformed UUID, area id, hack, and region plus unknown identifiers through the running router. |
| AC-6 | No published encounter table is represented distinctly from an empty/zero-rate table and is explained as unpublished data, not proof of impossibility. | Retail area lacking an encounter record; assert `encounters: null` and browser empty state. |
| AC-7 | The browser exposes keyboard-accessible hack, dataset, region, and area controls; shows only encounter data (species/form, method, time, exact level sets and slot shares) in the visual format of Bulbapedia's Johto Route 31 tables, with loading, empty, and failure states. No provenance, service-status, legend, or explanatory panels appear. | Compare downloaded reference HTML/CSS/icons with the running browser; exercise both hacks, differing time levels, overlays, keyboard focus, 320 px scrolling, and text enlargement; compare rendered facts with producer JSON. |
| AC-8 | Atlas has one supported extraction owner: sgss-data. The obsolete header-only Atlas extractor and its callers are removed. | Workspace package list and documentation/command review. |
| AC-9 | Area detail uses a bounded number of database queries independent of slot count and meets the recorded p95 budget under the documented local end-to-end measurement. | Query instrumentation and the reproducible area API benchmark. |

# Correctness boundaries

* Slot rates are integer basis points and express slot shares, not encounter
  frequency. Format percentages using integer arithmetic only.
* Preserve every method/time/slot distinction and the source's partial overlay
  groups. Never normalize groups to 10,000 basis points.
* The wiki's `Rate` heading denotes these published slot shares, not per-step or
  per-rod probability. Overlay groups stay separate. Differing time-level sets
  use repeated species rows, as on the wiki, without copying a rate into a new
  time column. Missing cells are an accessible dash, never fabricated zero.
* Presentation follows [Bulbapedia Johto Route 31](https://bulbapedia.bulbagarden.net/wiki/Johto_Route_31);
  wiki encounter values and HG/SS availability are not substituted for hack
  facts. Games shows only the selected hack. Wiki-derived badge palettes are
  decorative, not hacked type facts; asset sources remain in repository manifests.
* `area` is the zone id, not the encounter archive member; names are not keys.
* A missing encounter record means no published encounter data for that area.
* No coordinates, completeness flags, inferred source facts, or extracted
  counts are added.

# Out of scope

Geographic artwork, items, events, evolutions, trainers, tutors, breeding,
occurrence identity, and appearance-flag changes.
