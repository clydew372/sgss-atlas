---
type: Requirement
title: R-02 Area Encounter Data Vertical Slice
description: Atlas validates producer-attested datasets, publishes the area/encounter projection, and compares the two published hacks in independent location/floor charts.
tags: [requirement, data, api, accessibility]
status: draft
generated: { by: oh-my-pi/openai-codex-gpt-6-luna, at: 2026-10-12T00:00:00Z }
sources:
  - id: user-requirement
    resource: "scope: implementation requirement in the current Atlas development session; outside this repository"
    title: First real Atlas data vertical slice
    author: human:clydew372
  - id: producer-model
    resource: "../../../../sgss-data/crates/dataset/src/model.rs"
    title: Producer-supported dataset model
    author: human:clydew372
  - id: producer-attester
    resource: "../../../../sgss-data/crates/dataset/src/conformance.rs"
    title: Producer complete-document conformance attester
    author: human:clydew372
---

# Start here

Use the [acceptance table](#acceptance) for required observable checks. The
[ingestion and serving architecture](../architecture/dataset-ingestion-and-area-serving.md)
owns the HTTP/persistence contract; the [area encounter model](../models/area-encounters.md)
owns decision partitions and browser transitions. The [map requirement](r03-overworld-map.md)
owns map and time-view behavior.

# Requirement

Atlas MUST import only producer-supported, fully attested datasets. A successful
import atomically replaces the dataset's area/encounter projection and publishes
it for its hack. The browser MUST use both published hacks, provide one flat
Area selector, and present each selected location's published facts together
without pooling source-zone data or inventing identities. Source provenance
remains inspectable through the scoped API. ROM extraction and schema ownership
remain with `sgss-data`.

The detailed persistence, HTTP, and consumer boundaries live in the
[ingestion and serving architecture](../architecture/dataset-ingestion-and-area-serving.md);
the [area encounter model](../models/area-encounters.md) partitions the cases
used to derive verification.

# Oracle

The producer's supported parser and full-document attester are the acceptance
oracle. For Atlas behavior, compare persisted and served values field by field
with the producer document, including provenance. This proves faithful
consumption, not semantic correctness of every producer source span. Database
state before and after a rejected import establishes atomicity. HTTP status and
JSON establish API behavior; the running browser establishes user-visible
behavior. The architecture records producer-origin and measurement limits.

# Acceptance

| ID | Observable obligation | Evidence |
| --- | --- | --- |
| AC-1 | Malformed, unsupported, or nonconforming complete documents are rejected before any database change, including errors in unprojected producer families. | Producer fixtures and complete retail documents; compare disposable database state before and after rejection. |
| AC-2 | Imported identities and projected facts remain dataset-scoped, preserve source values and provenance, and coexist across distinct schema-version identities. | Query imported fixtures and retail data; compare a populated projection with its source document. |
| AC-3 | Re-import replaces the same identity's projection without duplicates; importing a distinct identity preserves existing datasets. | Repeat and cross-identity import against an isolated PostgreSQL database. |
| AC-4 | Publication changes atomically on successful import, preserves history, and never guesses among ambiguous historical identities. | Import success/rollback, history, and migration cases. |
| AC-5 | Dataset, area, and canonical-location routes require explicit identity scope, return deliberate JSON 400/404 responses (and 503 where canonical history is unavailable), and do not fall through to static HTML. | Exercise malformed and mismatched scope, unknown identities, unavailable historical catalog, and unmatched API routes. |
| AC-6 | Missing publication/page/member/table, published-empty data, zero-share slots, failures, retries, and late responses retain distinct behavior; retry refreshes publication and index, and stale responses cannot replace the current selection. | API fixtures and running-browser state transitions. |
| AC-7 | The browser uses the published pair and flat Area selector; page-level content and each visible floor/range render as independent encounter tables, with floor/range headings above rather than inside their tables, while source-member facts and provenance remain distinct. | Compare selector and rendered rows with scoped APIs; exercise floor grouping, external headings, repeated table headers, labeled horizontal scroll regions, page states, and keyboard navigation in the running browser. |
| AC-8 | Atlas has no competing ROM extraction/schema owner; imports use the sibling `sgss-data` producer. | Workspace and command review. |
| AC-9 | Area and canonical page detail query counts are bounded independently of slot count; area detail meets its repeatably checked local p95 budget, and page detail has a documented 150 ms local target. | Query-count instrumentation; the [area API attestation](../computations/bench-area-api-attestation.md) measures area detail repeatably. Page detail has only a one-time producer-schema-v9 local observation (42.20 ms), not a repeatable benchmark; producer-schema-v10/v11 and deployment performance remain unverified. |
| AC-10 | Imported schema-v10/v11 Headbutt records and provenance remain dataset/member scoped; the browser presents published A/B/C groups as rows in the general wild encounter table, without adding shares or classifying trees as normal/special. Group A and B dividers retain their group labels; a published v11 special-tree location replaces the Group C label and separates Group C charts whose text differs between hacks. Headbutt Location cells show the locally served Bulbapedia Johto or Kanto tree sprite when the area's region matches a published variant; other regions keep the text label without an icon. | Compare imported and served Headbutt facts, special-tree location, and provenance with producer input; exercise group divider rows, the Group C location line omission, group-specific species, levels, shares, and tree-count-free labels on the running browser. Verify Johto/Kanto sprite selection from the local asset manifest. |

# Correctness boundaries

* Rates are integer basis points representing published slot shares, not
  encounter frequency. Never normalize partial overlays or add shares across
  hacks.
* Missing cells, published zero, absent tables, and published empty tables are
  distinct. No absence implies in-game unavailability.
* Preserve producer facts and keep their provenance scoped to the dataset and
  member that supplied them. Presentation grouping does not establish shared
  source evidence.
* Page-level encounter content and each visible floor/range use separate tables,
  with the floor/range heading above its table rather than as a table row. Only
  consecutive, verified floors with complete nonempty inspected tables and
  identical paired visible charts, source states, and formats may share a
  labeled range; B1F immediately precedes 1F. Differences, gaps, missing, empty,
  or uninspected tables remain separate. Grouping never pools rows, source
  facts, or rates.
* Headbutt rates are slot shares within their published group; they do not
  describe the probability of finding a tree or triggering an encounter. Keep
  Groups A, B, and C distinct and do not present a separate special-tree
  category. The Group C location text is shown only as the producer published
  it; Atlas never supplies one.
* Bulbapedia tables are layout references, not factual oracles for SGSS
  encounters or availability. Do not derive producer-unbound identities from
  styling or guide labels.

# Scope

The served slice includes ordinary encounters and the producer's separate
Headbutt family; it still excludes items, events, evolutions, trainers, tutors,
and breeding. The overworld map and tables are coordinated presentation views
over this slice; see [R-03](r03-overworld-map.md) for period filtering and complete
comparison. They do not add encounter occurrence identities or appearance-flag changes. The architecture concept records
presentation details and evidence.
