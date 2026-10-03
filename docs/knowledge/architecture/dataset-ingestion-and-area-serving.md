---
type: Architecture
title: Dataset Ingestion and Area Serving
description: The Atlas boundary to the producer-supported sgss-data schema, PostgreSQL publication, and the explicit area/encounter HTTP contract.
tags: [architecture, dataset, database, api, provenance]
status: draft
generated: { by: oh-my-pi/openai-codex-gpt-6-luna, at: 2026-09-24T00:00:00Z }
sources:
  - id: producer-schema
    resource: "scope: current schema model and attester in the sibling sgss-data repository"
    title: Producer-supported dataset schema and version-aware parsing
    author: human:clydew372
  - id: producer-origin-audit
    resource: "scope: v4 extraction source and producer domain model in the sibling sgss-data repository"
    title: Field-origin semantics for postgame regions and item gates
    author: human:clydew372
  - id: interface-budget
    resource: ../architecture/interface-information-budget.md
    title: Interface Information Budget
  - id: encounter-crosscheck
    resource: "scope: shipped Pokemon Locations V1.05 document; outside this repository at /mnt/data12/games/roms/Sacred Gold & Storm Silver V1.05/Documents/Pokemon Locations.pdf"
    title: ROM-versus-document encounter cross-check
    author: human:drayano
---

# Context

Atlas needs a first vertical slice without becoming a second ROM parser or schema
owner. The producer exposes the typed `Dataset::parse` entry point, which probes
the schema major before deserializing, and `conformance::attest`, which verifies
provenance coverage and cross-record invariants. Atlas consumes those APIs before
opening its publication transaction. See R-02 for observable acceptance checks.

# Designs considered

| Design | Performance disposition | Foreclosure |
| --- | --- | --- |
| Normalize dataset identity, areas, species/forms, encounter tables, and slots in PostgreSQL; store each producer provenance collection as JSONB; use indexed filters and one joined detail query. | List is one indexed query; detail is a fixed one-query join regardless of slot count. PostgreSQL can filter region and serve as the sole source of truth. | Requires migrations and one transaction per import. |
| Store the whole producer document as JSONB and interpret it during every request. | Simpler write path, but region filtering and slot/species joins lack typed relational indexes and repeat document traversal on every read. | Forecloses the existing index-only and bulk-query paths. |

# Decision

Use normalized PostgreSQL rows for the area/encounter serving slice. Preserve
`schema_version`, producer name/version, hack, hack version, ROM title, and game
code in a dataset identity row. Scope every area, species/form, encounter table,
and slot row by its dataset id. Keep the producer's field provenance as JSONB
without transforming or discarding its tagged origin shape.

The current Cargo manifest resolves `sgss-data` from the sibling checkout. Atlas
does not invoke its own extraction code or deserialize fields into a second
schema. The producer crate is `publish = false`, no producer Git remote is
configured in the available checkout, and the GitHub workflow checks out Atlas
alone. A clean runner therefore lacks an authoritative source and immutable
revision; CI readiness requires the human to provide the producer distribution
or access strategy and revision. Local verification uses the sibling checkout.

Import reads the complete producer-supported input (currently schema v8) and calls `Dataset::parse`, then
`conformance::attest`, which validates every published family, including
`area_connections`, `battle_occurrences`, and `item_acquisitions`. Atlas persists
only the area/encounter serving projection; the other families do not create
Atlas tables or API surfaces. Both checks finish before any publication
transaction begins.

The transaction upserts the exact dataset identity, replaces its projected
children, and commits once. `schema_version` is part of identity: older stored
rows remain unchanged, and a different schema version coexists under a distinct identity. An
exact repeat import has the same dataset id and replaces rows under that id; a
different producer, schema, ROM, hack, or hack version is a different dataset
and coexists.

The dataset and area data routes are:

* `GET /api/datasets` — selectable dataset identity records; no facts or counts.
* `GET /api/areas?dataset_id=<uuid>&hack=<hack>[&region=<region>]` — area id,
  name, and region for one explicitly selected dataset; `region` is an indexed
  database filter.
* `GET /api/areas/{id}?dataset_id=<uuid>&hack=<hack>&fields=slots` — area id,
  name, region, and `encounters`. `encounters` is `null` if no encounter record
  was published; otherwise it contains the source's slots and the record-level
  `slots` provenance. Each slot retains its original slot index, method, time,
  basis-point share, species/form, levels, and the species-name provenance.

`hack` and `dataset_id` are both required and must identify the same dataset.
Malformed ids/query values receive JSON 400 responses. Unknown datasets or
areas receive JSON 404 responses. API paths must not fall through to the static
HTML service. Detail is one SQL query with left joins; list is one query after a
fixed dataset-identity check. No database access occurs inside a slot or area
loop.

Operational routes are `GET /api/health` (process liveness), `GET /api/version`
(build identity; see [R-01](../requirements/r01-version-endpoint.md)), and
`GET /api/ready` (database readiness). Readiness returns 503 when PostgreSQL
is unconfigured or unreachable. These operational API routes remain available;
the player-facing page does not render a service-status panel or fetch them.

The browser keeps two explicit selectors, “Sacred Gold dataset” and “Storm
Silver dataset,” followed by one flat Area selector spanning all published
Johto, Kanto, and Postgame areas. There is no region menu or grouping; the
browser requests both complete area lists without the optional `region` query.
The HTTP API retains that filter for other consumers. The internal TypeScript
area client accepts only dataset id and hack; its sole browser caller no longer
exposes a region argument. Dataset version and short id remain available for
disambiguation. It fetches both area lists in parallel, and both
selected area details in parallel, using the existing explicit
`dataset_id`/`hack` routes above. A browser-only paired projection is chosen
instead of a joined API: it adds no backend interface or persistent coupling,
and requires two requests per operation. No performance advantage is claimed.
The browser keeps one response state keyed to the selected dataset pair and
area; stale responses cannot replace a newer selection. An API failure blocks
the incomplete paired table and provides retry.

Only area choices with the same numeric id, exact name, and region in both
datasets may be shared. A name or zone id alone is insufficient; unmatched
areas remain selectable for their owning hack. A missing dataset, missing area,
unpublished table (`encounters: null`), and published empty table are distinct
per-hack states and do not imply in-game unavailability.

One Bulbapedia-style table presents Pokémon, a Games group with Sacred Gold and
Storm Silver cells, Location, Levels, and Rate. Sources remain in the scoped API, not visible disclosures. A colored
game label means the exact published row exists; a muted label means no matching
row was published, not impossibility. Merge display rows only when method,
exact time family/literal, species id/form/name, presence versus zero, rates,
and complete level sets all match. Differing facts remain hack-specific. Never
sum identical rates across hacks. Retain split versus all-day separation,
partial overlays, level gaps, forms, and unknown methods/times. The combined
projection contains display facts only, never an unlabeled first-hack source
record. Original slots and provenance stay associated with each dataset in API
responses and the single-hack aggregation.
Rate values remain integer basis points representing published slot shares, not
encounter frequency; overlay shares are never normalized.

Table artwork and badge palettes are local, documented presentation assets, not
producer facts. Provenance stays in the API; artwork sources stay in local manifests.
Producer limitations below are historical observations, not newly attested counts.

The producer's V1.05 `places` cross-check reports ROM/document disagreements
for both retail datasets. Atlas preserves the producer's ROM-derived values and
their provenance; it does not rewrite rates to make the shipped guide agree.
The browser makes no claim that the guide and image agree.

A domain review of historical schema-v4 artifacts found two producer-owned source
limitations. Full-document attestation checks provenance coverage; it does not
independently prove that every cited span yields the final derived value:

* Each retail artifact has 13 `postgame` areas whose region is normalized from
  the shipped document's accessibility order, while `areas.region` provenance
  names only the ARM9 map-header record. Route 28, area 32, is one example:
  region `postgame` cites ARM9 member 0, offset 1,011,424, length 24.
* `item_acquisitions` is outside Atlas's stored projection. Its `gate`
  provenance cites an ARM9 area header even though the unknown gate's raw flag
  comes from an event-file appearance flag. Each retail artifact has 272
  affected acquisitions; `item:6:4:140` reports raw flag 16,338 at event
  archive `a/0/3/2`, member 4, offset 140 (flag byte at +8), but cites ARM9
  member 0, offset 1,010,800, length 24.

Atlas passes these origins through without repair. Producer-source corrections
and regenerated artifacts are required before treating those fields as
semantically source-verified; successful attestation and consumer equality do
not provide that proof.

# Entitlement

The dataset list and area endpoints are new public affordances. Bottleneck
likelihood: area detail is requested when an area is selected and may return
many slots, so explicit `fields=slots` and a bounded joined query are justified.
Blast radius: the browser ships with this API, but the HTTP contract is public
and should remain minimal. No count, slot-order promise, capacity, or data
completeness claim is added.

The public Rust entry points `import_json` and `migrate_database` are package
interfaces shared by the API and import command. Bottleneck likelihood: low;
they run once per import or service startup, not per request. Blast radius:
limited to the Atlas API package's binary callers, which must change together
with either signature.

The combined TypeScript projection is an internal UI/test interface. Bottleneck
likelihood: low, evaluated for one selected area's two finite slot lists.
Blast radius: the encounter renderer and its projection tests; no HTTP/schema
contract changes. Its inputs and intermediate maps are per-call; output facts
are readonly, and it exposes no source records under a shared game label.

# Performance disposition

The design keeps the existing bulk-query, index-only, and PostgreSQL-source-of-
truth decisions available. The area-detail p95 budget is 150 ms end-to-end; the
local benchmark records the request count and p95 over a populated area. Timing
is an observation on the workstation, not a deployment guarantee. No allocation
claim is made for SQLx row decoding or Axum JSON serialization.

# Testability

* **Controllable input:** producer fixture JSON controls schema, identity,
  areas, species, slots, and provenance; a disposable PostgreSQL database starts
  empty or is reset by dropping only the test-created database.
* **Observable output:** import receipts, persisted rows, HTTP status/JSON,
  query counts, benchmark p95, and the rendered browser DOM are externally
  observable.
* **Reset:** each test owns a uniquely named disposable database or runs inside
  a rollback transaction; an exact re-import uses the same identity and is
  directly observable without reset.
* **Seams:** dataset parsing and attestation use the producer crate; PostgreSQL
  is a real disposable database for integration checks; browser requests use the
  running Atlas API; ROM images are inputs only to the producer's local
  runbook.
