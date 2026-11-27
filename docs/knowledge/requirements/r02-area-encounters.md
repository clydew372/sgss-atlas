---
type: Requirement
title: R-02 Area Encounter Data Vertical Slice
description: Atlas validates producer-attested datasets, publishes the area/encounter projection, and compares the two published hacks in independent location/floor charts.
status: draft
generated: { by: oh-my-pi/anthropic-claude-opus-5-5, at: 2026-11-27T00:00:00Z }
sources:
  - { id: producer-model, resource: ../../../../sgss-data/crates/dataset/src/model.rs }
  - { id: producer-attester, resource: ../../../../sgss-data/crates/dataset/src/conformance.rs }
  - { id: importer, resource: ../../../crates/api/src/importer.rs }
  - { id: api, resource: ../../../crates/api/src/area.rs }
  - { id: browser, resource: ../../../src/App.tsx }
---

# Requirement

Atlas imports only producer-supported, fully attested datasets. A successful
import atomically replaces that dataset's projection and publishes it for its
hack. The browser uses both published hacks, offers one flat Area selector, and
shows each location's published facts together without pooling source zones or
inventing identities. ROM extraction and schema stay with `sgss-data`. Routes
and storage are in [Dataset Ingestion and Area Serving](../architecture/dataset-ingestion-and-area-serving.md);
layout is in [Location Table Formatting](../architecture/location-table-formatting.md);
time filtering and the map are in [R-03](r03-overworld-map.md).

# Correctness boundaries

* Rates are integer basis points of published slot shares, not encounter
  frequency. Never normalize partial overlays or add shares across hacks or
  zones. Headbutt shares are within their group, not tree or trigger odds.
* Missing cells, published zero, absent tables (`encounters: null`) and
  published empty tables are distinct. No absence implies in-game unavailability.
* Provenance stays scoped to the dataset and member that supplied it; grouping
  rows for display never merges source records.
* Bulbapedia and the shipped hack guide are not oracles for SGSS facts.

# Oracle

The producer's parser and full-document attester accept the input. Persisted
and served values must equal the producer document field by field, including
provenance; that proves faithful consumption, not source truth. Database state
before and after a rejected import shows atomicity; HTTP status and JSON show
API behavior; the running browser shows user-visible behavior.

**Import:** malformed JSON, an unsupported schema major and a conformance
failure (even in an unprojected family) all stop before the transaction and
leave every row unchanged. A write failure rolls back. Re-importing the same
identity replaces its rows without duplicates; a different identity coexists.

**API partitions:** malformed dataset UUID → 400, unknown → 404; missing,
unknown or mismatched `hack` → 400; area id that is non-decimal, negative or
above `u16::MAX` → 400, unpublished → 404; missing `fields=slots` → 400. Rates
0, 1, 9,999 and 10,000 bp render as 0%, 0.01%, 99.99% and 100%.

**Publication and choices:** each hack uses its server-published identity,
never the first or newest-looking one in a list. One hack unpublished keeps the
other usable and names the gap; neither published disables Area. A page or raw
zone is offered when either hack has an ordinary or Headbutt slot (zero-share
slots count; empty tables do not). Pages pair by page ID and revision with
matching title and permalink; raw zones pair by zone ID, ROM name, region,
both map-member identities and identity status.

**Paired rows:** identical display facts (method, time, species and form,
presence versus zero, rates, levels, Headbutt group and Group C text) may share
one row labelled with both games. Any difference keeps separate rows.

**Headbutt:** `headbutt_encounters: null` (pre-v10) renders nothing; a record
with no groups renders no section. Groups A and B are named in the Location
cell. Group C shows the published `special_tree_location` instead of its label,
or no location line when it is `null`; Atlas never supplies text. A location
with zero special trees, or text that is empty, padded or over 256 characters,
is rejected as malformed.

**Browser states:** loading, failure, missing publication, no table, published
empty and unresolved source stay distinct. A failed required request blocks the
paired table and offers retry; retry refreshes publication, indexes and detail
under one epoch, and responses for an older pair, selection or epoch never
render.

# Acceptance

| ID | Obligation | Evidence |
| --- | --- | --- |
| AC-1 | Malformed, unsupported or nonconforming documents are rejected before any database change. | Producer fixtures; database state before/after. |
| AC-2 | Projected facts stay dataset-scoped with source values and provenance; schema-version identities coexist. | Compare imported rows with source documents. |
| AC-3 | Re-import replaces without duplicates; a new identity preserves existing datasets. | Repeat and cross-identity imports on a disposable database. |
| AC-4 | Publication changes atomically, preserves history, and never guesses among ambiguous historical identities. | Import success/rollback and migration cases. |
| AC-5 | Data routes require explicit scope, answer deliberate JSON 400/404 (503 without a v9 catalog), and never fall through to HTML. | Malformed, mismatched and unknown requests. |
| AC-6 | The browser states above stay distinct; stale responses cannot replace the current selection. | API fixtures and running-browser transitions. |
| AC-7 | The browser uses the published pair and flat selector; page content and each floor/range render as separate tables with headings above them. | Compare rendered rows with scoped APIs; keyboard and 320 px checks. |
| AC-8 | Imports use the sibling `sgss-data` producer; Atlas owns no extraction or schema. | Workspace review. |
| AC-9 | Detail query counts do not grow with slot count; area detail meets its p95 budget. | Query review; [Performance Budget](../architecture/performance-budget.md). |
| AC-10 | Headbutt groups and special-tree text follow the rules above. | Compare served facts with producer input; running browser. |
