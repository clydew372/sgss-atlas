---
type: Architecture
title: Dataset Ingestion and Area Serving
description: The producer boundary, PostgreSQL publication, HTTP contract, data ownership and the optimizations the design keeps or gives up.
status: draft
generated: { by: oh-my-pi/anthropic-claude-opus-5-5, at: 2026-11-27T00:00:00Z }
sources:
  - { id: producer-schema, resource: ../../../../sgss-data/crates/dataset/src/model.rs }
  - { id: producer-attester, resource: ../../../../sgss-data/crates/dataset/src/conformance.rs }
  - { id: importer, resource: ../../../crates/api/src/importer.rs }
  - { id: routes, resource: ../../../crates/api/src/main.rs }
  - { id: area-routes, resource: ../../../crates/api/src/area.rs }
  - { id: location-routes, resource: ../../../crates/api/src/area/location.rs }
  - { id: consumer, resource: ../../../src/api.ts }
  - { id: publication, resource: ../../../migrations/20261004000000_published_datasets.sql }
---

# Producer boundary and import

Atlas is not a second ROM parser or schema owner. The API crate depends on the
sibling `../sgss-data` checkout by path; CI checks out Atlas alone, so a clean
runner needs that producer revision provisioned by hand.

The importer calls `Dataset::parse` (schema v11) and `conformance::attest` on
the complete document, which validates every family, including ones Atlas does
not store. Only then does one transaction upsert the dataset identity (schema
version, producer, hack, hack version, ROM title, game code), replace its
areas, species/forms, encounter tables, slots, location catalog and Headbutt
rows, move that hack's publication pointer to it, and commit. Each section is
bound once as JSONB and expanded set-based. Provenance is stored as JSONB
unchanged. A different producer, schema, ROM or version is a new identity that
coexists with history. The migration that added publication only seeds hacks
with exactly one stored identity; ambiguous histories need a fresh import.

Conformance and consumer equality prove Atlas preserved the producer's output,
not that every cited span proves its value. A historical schema-v4 review found
13 `postgame` regions per retail artifact citing an ARM9 header rather than the
ordering they came from, and 272 item gates citing the wrong record; those are
`sgss-data` findings, not claims about current v11 data.

# Data HTTP contract

* `GET /api/datasets[?published=true]` — imported identities, or only the
  published one per hack. No facts or counts.
* `GET /api/locations?dataset_id&hack` — every canonical page summary and raw
  zone with `has_encounters` (ordinary or Headbutt slot exists; zero-share slots
  count, empty tables do not). No slots or detailed provenance. This is the only
  area listing.
* `GET /api/locations/{page_id}?dataset_id&hack&revision_id&fields=slots` — one
  pinned page, its sections and memberships, and each member zone's encounters.
  Revision ids are decimal strings.
* `GET /api/areas/{id}?dataset_id&hack&fields=slots` — ROM name, map members,
  identity/source states, provenance, `encounters` (`null` when unpublished) and
  `headbutt_encounters` (`null` before schema v10; v11 adds the nullable
  `special_tree_location`, pinned Bulbapedia text present only in the retail
  V1.05 images).

`dataset_id` and `hack` must name the same dataset. Malformed input is JSON 400,
unknown identities 404, and location reads on history without a v9 catalog 503.
API paths never fall through to the static HTML. Operational routes are
`/api/health` (liveness), `/api/version` ([R-01](../requirements/r01-version-endpoint.md))
and `/api/ready` (503 when PostgreSQL is unconfigured or unreachable); the page
does not call them.

Each data route is one SQL statement that assembles its JSON in PostgreSQL with
set-based subqueries; the handler forwards the text unchanged. No query runs in
a page, section, area or slot loop.

# Information budget

Responses promise only what was asked: integer basis-point rates, producer
ordinals and identities. They promise no counts, ordering beyond producer
ordinals, completeness flags or layout fields, because those bind query plans or
imply facts the producer does not attest. Requests carry intent instead:
explicit scope, `fields=slots`, `published=true`. When in doubt, prefer the
richer request you can add later over the response promise you cannot retract.
There is no search or pagination; the browser needs the whole catalog.

A new public interface records its bottleneck likelihood and blast radius here.
Current entries: the location index (every session, no slots), page and area
detail (one statement regardless of slot count), Headbutt fields (same
statement), the publication pointer (avoids guessing from version text), Rust
`import_json`/`migrate_database` (once per import or start), and frontend-only
types such as `EncounterTimeView` (compile-time, no wire change).

# Data ownership

| Datum | Owner | Access | Lifetime |
| --- | --- | --- | --- |
| ROM bytes | `sgss-data`; offline map builder | Read-only | Build only; never at runtime or import |
| Dataset rows and publication pointer | PostgreSQL | Importer writes in one transaction; handlers read | Persistent per identity / hack |
| Connection pool | API process | Cloned handle per handler | Process |
| Static frontend assets | API process | Read-only by path | Deploy |

No in-process mutable global state exists; adding one needs a row here first.

# Optimizations kept and given up

Kept: one bulk statement per request and per import section; no incidental
ordering promises, so index-only plans stay possible; map geometry precomputed
offline. Given up: an in-memory cache (PostgreSQL stays the single source of
truth until a need is measured); browsing historical datasets in the UI
(history stays reachable through scoped API ids); machine-independent tile bytes
(the GPU renderer is deterministic per machine). Review enforces these; no gate
proves the absence of queries in loops.

# Testability

Producer fixture JSON controls every input family. Integration tests use a
uniquely named disposable PostgreSQL database (`SGSS_TEST_DATABASE_URL`) and
observe receipts, rows, HTTP status and bodies. `/api/version` pins its exact
key set; data routes are asserted field by field but do not reject added
fields, so review any response-shape change against this concept.
