---
type: Architecture
title: Dataset Ingestion and Area Serving
description: The Atlas boundary to the producer-supported sgss-data schema, PostgreSQL publication, and the explicit area/encounter HTTP contract.
tags: [architecture, dataset, database, api, provenance]
status: draft
generated: { by: oh-my-pi/anthropic-claude-opus-5-5, at: 2026-11-27T00:00:00Z }
sources:
  - id: producer-schema
    resource: "../../../../sgss-data/crates/dataset/src/model.rs"
    title: Current producer dataset model and supported schema
    author: human:clydew372
  - id: producer-attester
    resource: "../../../../sgss-data/crates/dataset/src/conformance.rs"
    title: Producer full-document conformance attester
    author: human:clydew372
  - id: producer-limits
    resource: producer-provenance-limits.md
    title: Conformance scope and historical schema-v4 source-origin findings
  - id: interface-budget
    resource: ../architecture/interface-information-budget.md
    title: Interface Information Budget
  - id: encounter-crosscheck
    resource: "scope: shipped Pokemon Locations V1.05 document; outside this repository at /mnt/data12/games/roms/Sacred Gold & Storm Silver V1.05/Documents/Pokemon Locations.pdf"
    title: ROM-versus-document encounter cross-check
    author: human:drayano
  - id: producer-room-identities
    resource: "scope: sibling sgss-data v9 room crosswalk; mapping commit ea261a0 and current receipt 092268a"
    title: "Pinned Bulbapedia room labels correlated to HGSS map resources and ROM zones"
    author: human:clydew372
  - id: headbutt-rom-family
    resource: "scope: sibling sgss-data checkout, docs/knowledge/architecture/areas-and-encounters.md#headbutt-tables"
    title: Zone-indexed Headbutt groups and ROM provenance
    author: human:clydew372
  - id: headbutt-tree-locations
    resource: "scope: sibling sgss-data checkout, docs/knowledge/decisions/d43-special-tree-locations.md"
    title: Pinned Bulbapedia special-tree locations in producer schema v11
    author: human:clydew372
  - id: importer
    resource: ../../../crates/api/src/importer.rs
    title: Dataset validation and transactional publication
  - id: http-routes
    resource: ../../../crates/api/src/main.rs
    title: Serving routes and operational handlers
  - id: dependency
    resource: ../../../crates/api/Cargo.toml
    title: Sibling producer path dependency
  - id: ci
    resource: ../../../.github/workflows/ci.yml
    title: Current CI checkout and verification steps
---

# Start here

* **Import, schema boundary, or publication:** [Producer boundary and publication](#producer-boundary-and-publication).
* **Add or change a data route:** [Data HTTP contract](#data-http-contract), then
  record both entitlement factors in the
  [Interface Information Budget](interface-information-budget.md#entitlement).
* **Health, version, or readiness:** [Operational HTTP contract](#operational-http-contract).
* **Browser loading and selection:** [Browser consumer boundary](#browser-consumer-boundary).
* **Run it locally:** [Local development and dataset import](../workflow/local-development.md).
* **Acceptance checks:** [R-02](../requirements/r02-area-encounters.md).

# Context

Atlas imports and serves producer-owned data without becoming a second
ROM-to-dataset parser or schema owner. The producer exposes `Dataset::parse`
and `conformance::attest`; Atlas invokes both before opening its publication
transaction. Source-verification limits and historical findings belong to
[Producer provenance limits](producer-provenance-limits.md).

# Designs considered

| Design | Performance disposition | Foreclosure |
| --- | --- | --- |
| Normalize dataset identity, areas, species/forms, encounter tables, and slots in PostgreSQL; store each producer provenance collection as JSONB; build each response in one set-based statement. | Each data route is one statement regardless of slot count, and PostgreSQL is the sole source of truth. | Requires migrations and one transaction per import. |
| Store the whole producer document as JSONB and interpret it during every request. | Simpler write path, but region filtering and slot/species joins lack typed relational indexes and repeat document traversal on every read. | Forecloses the existing index-only and bulk-query paths. |

# Decision

## Producer boundary and publication

Use normalized PostgreSQL rows for the area/encounter serving slice. Preserve
`schema_version`, producer name/version, hack, hack version, ROM title, and game
code in a dataset identity row. Scope every area, species/form, encounter table,
and slot row by its dataset id. Keep the producer's field provenance as JSONB
without transforming or discarding its tagged origin shape.

The [API Cargo manifest](../../../crates/api/Cargo.toml) resolves `sgss-data`
from the sibling checkout. Atlas does not invoke dataset extraction or maintain
a second schema. The [CI workflow](../../../.github/workflows/ci.yml) checks out
Atlas alone and does not provision that sibling dependency. A clean runner
therefore needs a compatible producer distribution and immutable revision;
choosing and provisioning them remains a human-owned build prerequisite.

Atlas parses the complete producer-supported input (schema v11) with
`Dataset::parse`, then calls `conformance::attest`, which validates every
published family, including `area_connections`, `battle_occurrences`,
`item_acquisitions`, and `headbutt_encounters`. Atlas persists the
area/encounter/location projection plus the separate Headbutt counts, groups,
slots, and provenance; other families do not create Atlas tables or API
surfaces. Both checks finish before any publication transaction begins.

The transaction upserts the exact dataset identity, replaces its projected
children, and commits once. `schema_version` is part of identity: older stored
rows remain unchanged, and a different schema version coexists under a distinct identity. An
exact repeat import has the same dataset id and replaces rows under that id; a
different producer, schema, ROM, hack, or hack version is a different dataset
and coexists.

Publication is a PostgreSQL pointer from each hack to one exact dataset identity.
The importer updates it in the projection transaction: the latest successful
import becomes published, and rejection or rollback leaves the old pointer
intact. A forward migration initializes hacks with exactly one stored identity;
multiple historical identities do not establish recency and require a successful
re-import to select publication. No histories or producer facts are deleted.

## Data HTTP contract

The dataset and area data routes are:

* `GET /api/datasets` — all imported identity records, without facts or counts.
  `?published=true` requests only the publication pointer's identity per hack.
* `GET /api/areas/{id}?dataset_id=<uuid>&hack=<hack>&fields=slots` — exact ROM
  zone name, map members, tagged location/encounter states, area provenance,
  `encounters`, and `headbutt_encounters`. Ordinary `encounters` is `null` when
  no map-wide encounter record was published. `headbutt_encounters` is `null`
  for imports predating schema v10; otherwise it includes tree counts, the
  nullable `special_tree_location`, separately labelled A/B/C tables, source
  slots, and record provenance. A v10 zero-count area retains its explicit empty
  groups and provenance. `special_tree_location` is the producer's pinned
  Bulbapedia text locating the area's special (Group C) trees; it is `null` when
  the area has no special trees, for every import predating schema v11, and for
  a producer image without pinned descriptions (only the two retail V1.05
  images have them).
* `GET /api/locations?dataset_id=<uuid>&hack=<hack>` — all canonical page
  summaries and raw-zone metadata/presence for the selected dataset. Each zone's
  `has_encounters` is ordinary or Headbutt slot existence: zero-share slots
  count, a table marker without slots does not. It omits detailed source
  provenance and slot payloads, and is the only area listing; there is no
  separate `GET /api/areas` list.
* `GET /api/locations/{page_id}?dataset_id=<uuid>&hack=<hack>&revision_id=<decimal-u64>&fields=slots`
  — one pinned page, every section/membership, and each page-member zone's
  independent exact-area encounter payload.

`hack` and `dataset_id` are required and must identify the same dataset. Area
and page detail also require `fields=slots`; without it they answer JSON 400
(`fields=slots is required`). Page and revision identity are explicit; revision
ids remain decimal strings. Malformed ids/query values receive JSON 400 responses. Unknown datasets/pages/areas receive
JSON 404 responses. Location reads on history without a v9 catalog return 503
(`canonical locations require a v9 import`); historical area facts are never
backfilled with invented v9 state. API paths do not fall through to the static
HTML service. Each data request is one SQL statement, so it reads one snapshot
without an explicit transaction. Every data route assembles its JSON document
in PostgreSQL with set-based subqueries, and the handler forwards that text
unchanged. No database access occurs inside page, section, area, or slot loops, and slots are
never joined through section membership.

## Operational HTTP contract

Operational routes are `GET /api/health` (process liveness), `GET /api/version`
(build identity; see [R-01](../requirements/r01-version-endpoint.md)), and
`GET /api/ready` (database readiness). Readiness returns 503 when PostgreSQL
is unconfigured or unreachable. These operational API routes remain available;
the player-facing page does not render a service-status panel or fetch them.

## Browser consumer boundary

The browser selects the published dataset pair through one flat Area selector.
Mapped pages use source-backed page/section identities; unresolved
encounter-bearing zones retain their ROM name and zone ID. The UI composes
published facts for comparison but does not pool source-member slots, rates, or
provenance. Grouping and row presentation are documented in the
[R-02 oracle](../requirements/r02-area-encounters.md#oracle) and
[location formatting contract](location-table-formatting.md); the user-facing
obligations are in [R-02](../requirements/r02-area-encounters.md).

Headbutt facts remain a separate producer family, with group shares scoped to
their source tables. The shipped `Pokemon Locations` guide excludes Headbutt
and is not a factual cross-check. Published Group C location text participates
in chart identity; see the model for rendering and pairing behavior.

Selection loads per page/revision owner, not per section or member. Retry
advances a refresh epoch that replaces the dataset loader; the location-index
and detail loaders follow from its result. Each resource renders only the
result of its current loader, so a delayed response cannot replace the current
selection.

## Navigation boundary choice

Considered client-side first-identity/version sorting and detail-fetch filtering,
versus a database publication pointer and requested slot-existence metadata.
Choose the latter: unordered histories cannot define publication, and fetching
every detail just to populate a selector adds per-area requests. The pointer is
shared-for-write only in PostgreSQL and updated in one import transaction; no
latency improvement is claimed. Historical identities and explicit scoped detail remain available,
but the browser deliberately gives up player-selected history browsing.
See [data ownership](data-classification.md) and
[interface entitlement](interface-information-budget.md).

## Source-verification boundary

Pokémon sprites and table layout are presentation, not producer encounter
facts. Their contracts live in [Location Table
Formatting](location-table-formatting.md).

Atlas preserves producer values and provenance; it does not rewrite rates to
make the shipped `Pokemon Locations` guide agree. Conformance and consumer
equality do not independently prove each field's source semantics.
[Producer provenance limits](producer-provenance-limits.md) owns the retained
schema-v4 origin findings and explicitly separates them from current-schema
claims.

# Entitlement

Entitlement records (bottleneck likelihood and blast radius) for these routes,
the Headbutt fields, the publication pointer, the Rust import entry points and
the browser projections live in the
[Interface Information Budget](interface-information-budget.md#entitlement).

# Performance disposition

The design keeps the bulk-query, index-only, and PostgreSQL-source-of-truth
options available ([Foreclosure List](foreclosure-list.md)). Thresholds,
measured scope and evidence status belong to the
[Performance Budget](performance-budget.md); the set-based statements must not
trade completeness for latency. Handlers forward PostgreSQL's JSON text, and no
allocation claim is made for the response path.

# Testability

* **Controllable input:** producer fixture JSON controls schema, identity,
  areas, species, slots, and provenance; a disposable PostgreSQL database starts
  empty or is reset by dropping only the test-created database.
* **Observable output:** import receipts, persisted rows, HTTP status/JSON,
  query counts, the area-detail p95 attestation, and the rendered browser DOM are externally
  observable.
* **Reset:** each test owns a uniquely named disposable database or runs inside
  a rollback transaction; an exact re-import uses the same identity and is
  directly observable without reset.
* **Seams:** dataset parsing and attestation use the producer crate; PostgreSQL
  is a real disposable database for integration checks; browser requests use the
  running Atlas API. ROM-to-dataset inputs come from the producer's local
  runbook; the separate Atlas map builder reads ROMs only for offline assets.
