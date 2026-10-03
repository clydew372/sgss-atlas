---
type: Requirement
title: R-02 Area Encounter Data Vertical Slice
description: A consumer imports producer-attested datasets, selects explicit Sacred Gold and Storm Silver datasets, and compares published encounter facts together; origins remain available through the API.
tags: [requirement, data, api, accessibility]
status: draft
generated: { by: oh-my-pi/openai-codex-gpt-6-luna, at: 2026-09-24T00:00:00Z }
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

# Statement

SGSS Atlas consumes complete producer-attested dataset documents through
`sgss-data::model::Dataset::parse` and `sgss-data::conformance::attest`, then
atomically persists only the area/encounter projection and provenance in
PostgreSQL. Each successful import publishes its exact dataset for its hack.
The browser uses those publications automatically and offers one flat Area
selector containing only Johto/Kanto/Postgame areas with encounter slots in at
least one hack, without version or region dropdowns. After an area is selected, one table presents
published encounter facts from both hacks in one table. Sources remain
inspectable through each dataset's scoped API, not visible source panels. Atlas does not extract ROM facts or
reimplement the producer schema.

# Consumer boundary

The producer owns ROM extraction, the published schema, version-aware parsing,
and conformance. Atlas is a read-only consumer of that boundary. The database is
the serving source of truth; the browser reads facts only through Atlas HTTP
routes. Dataset identity includes schema version, producer name/version, hack,
hack version, ROM title, and game code. Area identity is scoped by dataset and
hack; neither the numeric zone id nor the display name is globally unique.

The HTTP consumer selects both `dataset_id` and `hack` for each dataset.
`GET /api/datasets?published=true` provides the current publication per hack;
the unfiltered route still lists historical identities. `GET
/api/areas?dataset_id=…&hack=…&fields=encounter_presence` lists all areas and a
`has_encounters` boolean based on slot existence, not positive rates or table
markers. Without the field request, the area identity response is unchanged.
The API retains its optional `region` filter, but the browser does not send it.
`GET /api/areas/{id}?dataset_id=…&hack=…&fields=slots` returns area metadata
and either the published encounter table or explicit `null` when that dataset
has no published table for the area. The browser reads published datasets'
lists and details through explicitly scoped routes. `null` is not a claim
that encounters are impossible in the game.

For area selection, the browser may offer one shared choice only when both
records have the same numeric area id, exact name, and region. Matching by name
alone or by zone id alone is forbidden. An unmatched area remains selectable
for its owning hack only if that area has slots. A shared choice survives if
either hack has slots, and retains both matching owners so an unpublished or
empty counterpart is reported truthfully.

Published game/version identity remains visible as plain text, not selectable
controls. The selected area heading includes its published region without adding
a region filter. Missing versions or publications are not inferred from history.

# Oracle

The oracle is the producer's supported model (currently schema v8) and conformance attester,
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
| AC-1 | The import command accepts a complete producer-supported document only after version-aware parsing and full-document conformance attestation, including facts outside Atlas's projection. Malformed, unsupported-major (including genuine v3), or invalid documents leave database state unchanged. | Current complete retail documents and producer fixtures; disposable-PostgreSQL before/after check; malformed, unsupported-major, provenance-invalid, and unprojected-fact-invalid documents. |
| AC-2 | Import persists schema/producer/game identity plus the area/encounter serving projection, names, slot details, and source provenance. Distinct schema-version identities coexist; facts from the two hacks remain separate even when area ids/names match. | Query imported synthetic and retail datasets; compare a populated area and provenance to its source JSON; verify both hack identities and schema-version separation. |
| AC-3 | Re-importing the same complete dataset replaces its scoped facts without duplicate accumulation; importing a distinct identity preserves both datasets. | Repeat exact import and compare identities and row contents; import second hack and verify first remains unchanged. |
| AC-4 | Dataset listing supports explicit published-only intent; successful imports atomically update one publication per hack while preserving history. Area listing requires explicit dataset and hack selection; optional region filters are applied by PostgreSQL and `fields=encounter_presence` requests exact slot-existence metadata. Detail requires `fields=slots`; rates remain integer basis points. | Actual HTTP requests; publication success/rollback and history checks; absent/empty/zero-rate presence cases; unchanged unrequested identity JSON shape and scoped facts. |
| AC-5 | Malformed identifiers and query values return deliberate JSON 400 errors; unknown dataset/area identities return JSON 404 errors, never the static HTML fallback. | Exercise malformed UUID, area id, hack, and region plus unknown identifiers through the running router. |
| AC-6 | Dataset absence, area absence, an unpublished encounter table (`encounters: null`), and a published empty table remain distinct states for each hack. No state implies game unavailability. API failures block a misleading partial paired table and expose retry; late responses cannot replace state for a different selected dataset pair or area. | Exercise missing identity/area/table, published empty slots, each request failure, retry, and delayed responses on the running browser. |
| AC-7 | The browser automatically uses each hack's published dataset, with no version dropdowns. One flat Area selector contains only exact Johto/Kanto/Postgame choices having slots in at least one published dataset, including zero-rate slots. No region menus or groups appear. One accessible Bulbapedia-formatted table presents both datasets' species/form, method, time, exact levels, and slot shares; identical complete facts share a row and differing facts remain hack-specific. Loading, empty, and failure states are clear. No provenance, service-status, legend, or explanatory panels appear; origins remain accessible through the scoped API. | Compare Area choices with the exact encounter-bearing union of both scoped API lists; verify one native select, publication identity/captions, region-spanning navigation, absent/empty counterparts, zero-rate retention, retry, keyboard interaction, and 320px layout. Compare rendered facts independently to producer/API facts. |
| AC-8 | Atlas has one supported extraction owner: sgss-data. The obsolete header-only Atlas extractor and its callers are removed. | Workspace package list and documentation/command review. |
| AC-9 | Area detail uses a bounded number of database queries independent of slot count and meets the recorded p95 budget under the documented local end-to-end measurement. | Query instrumentation and the reproducible area API benchmark. |

# Correctness boundaries

* Slot rates are integer basis points and express slot shares, not encounter
  frequency. Format percentages using integer arithmetic only.
* Preserve every method/time/slot distinction and the source's partial overlay
  groups. Never normalize groups to 10,000 basis points or add rates across
  hacks.
* The wiki's `Rate` heading denotes published slot shares, not per-step or
  per-rod probability. In the paired table, a colored game label means that the
  exact published row exists for that hack; a muted label means no matching row
  was published, not that the game makes the encounter impossible. Missing
  cells remain distinct from an explicitly published zero.
* Within an existing split-time display row, three present and exactly equal
  Morning/Day/Night shares render once in a white cell spanning those three
  columns, with all three times named accessibly. Equal published zero renders
  `0%`; any missing or differing share remains separate. This is presentation
  only: no rates are added, level-scoped rows are not recombined, and `all` or
  unknown time literals are not reclassified.
* Merge display rows across hacks only when method, exact time family and time
  literal, species id/form/name, presence versus zero, rates, and complete level
  sets all match. Otherwise retain separate hack-specific rows. Equal rates are
  never summed. Preserve split-time versus all-day distinctions, partial
  overlays, level gaps, forms, and unknown methods/times.
* Present explicit per-hack states for no published dataset, no matching area,
  `encounters: null` (no published table), and a published empty table. API
  failures block an incomplete paired table and offer retry. Late responses for
  a different dataset pair or area cannot overwrite current state.
* Presentation follows [Bulbapedia Johto Route 31](https://bulbapedia.bulbagarden.net/wiki/Johto_Route_31),
  with equal split-time rate cells merged as on
  [Mt. Silver](https://bulbapedia.bulbagarden.net/wiki/Mt._Silver);
  wiki encounter values and HG/SS availability are never substituted for hack
  facts. Local table art, icons, and palettes are presentation assets, not
  producer facts; retain their source attribution and local provenance.
* `area` is the zone id within its dataset, not the encounter archive member;
  names and zone ids are not globally unique. Shared area choices require exact
  numeric id, name, and region equality; unmatched areas remain selectable for
  their owning dataset when they have slots. A table marker alone is insufficient.
* No coordinates, completeness flags, inferred source facts, or extracted
  counts are added.

# Out of scope

Geographic artwork, items, events, evolutions, trainers, tutors, breeding,
occurrence identity, and appearance-flag changes.
