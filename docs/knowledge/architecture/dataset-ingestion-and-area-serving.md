---
type: Architecture
title: Dataset Ingestion and Area Serving
description: The Atlas boundary to the producer-supported sgss-data schema, PostgreSQL publication, and the explicit area/encounter HTTP contract.
tags: [architecture, dataset, database, api, provenance]
status: draft
generated: { by: oh-my-pi/openai-codex-gpt-6-luna, at: 2026-10-04T23:10:25Z }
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
  - id: table-formats
    resource: "scope: pinned 143-article Bulbapedia inventory at ~/.cache/sgss-data/references/bulbapedia/articles/inventory.tsv; derived catalog src/bulbapediaTableFormats.json"
    title: Location-specific HeartGold/SoulSilver Catch table formats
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

The dataset and area data routes are:

* `GET /api/datasets` — all imported identity records, without facts or counts.
  `?published=true` requests only the publication pointer's identity per hack.
* `GET /api/areas?dataset_id=<uuid>&hack=<hack>[&region=<region>]` — area id,
  ROM name, and region for one explicitly scoped dataset; `region` is a database
  filter. `fields=encounter_presence` additionally requests `has_encounters`,
  calculated by ordinary or Headbutt slot existence. Zero-share slots count; a
  table marker without slots does not.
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
  summaries and raw-zone metadata/presence for the selected dataset. It omits
  detailed source provenance and slot payloads.
* `GET /api/locations/{page_id}?dataset_id=<uuid>&hack=<hack>&revision_id=<decimal-u64>&fields=slots`
  — one pinned page, every section/membership, and each page-member zone's
  independent exact-area encounter payload.

`hack` and `dataset_id` are required and must identify the same dataset. Page and
revision identity are explicit; revision ids remain decimal strings. Malformed
ids/query values receive JSON 400 responses. Unknown datasets/pages/areas receive
JSON 404 responses. Location reads on history without a v9 catalog return 503
(`canonical locations require a v9 import`); historical area facts are never
backfilled with invented v9 state. API paths do not fall through to the static
HTML service. Each location request uses one read-only repeatable-read
transaction and no more than three set-based data SELECTs; exact-area detail is
one joined query. No database access occurs inside page, section, area, or slot
loops, and slots are never joined through section membership.

Operational routes are `GET /api/health` (process liveness), `GET /api/version`
(build identity; see [R-01](../requirements/r01-version-endpoint.md)), and
`GET /api/ready` (database readiness). Readiness returns 503 when PostgreSQL
is unconfigured or unreachable. These operational API routes remain available;
the player-facing page does not render a service-status panel or fetch them.

The browser uses one flat Area selector of eligible mapped pages plus raw
non-mapped zones with ordinary or Headbutt slots. Selecting a page loads its
complete page detail. Page-level entries use their own encounter table; each
visible floor or verified same-chart floor range has a separate table with its
heading visibly above the table, its own source-styled header/footer, and
horizontal scroll region. Mapped members whose encounter source is explicitly
`no_table` are omitted from ordinary-encounter presentation; Headbutt rows may
still appear in the applicable chart without implying ordinary encounters exist.

Only consecutive floors with verified coverage, complete nonempty inspected
tables, identical paired visible charts (ordinary and Headbutt), identical
dataset/source states, and identical resolved formats share a range-labelled
table showing actual coverage. B1F immediately precedes 1F; gaps and differences
remain separate. Other floor/range/member sections remain identifiable within
their own table only when they contain visible encounter content. Empty or
non-visible sections are omitted rather than rendered as empty headings or
“not published” placeholders. Each floor presents ordinary encounters first,
then separately identified swarm/sound methods. Headbutt Groups A, B, and C use
the same Pokémon/Games/Location/Levels/Rate structure; divider headings show
“Headbutt” above “Group A/B/C”, and Location cells read “Headbutt”. All
source-zone slots, rates, and provenance remain associated with their
independent dataset/member; table grouping neither concatenates facts nor
establishes shared source evidence. Differing facts and unresolved,
published-empty, or uninspected sources retain their own table sections and
feedback. Raw fallback labels retain the ROM name and zone ID. Headbutt facts
and provenance are exposed through the existing scoped detail routes.

The producer's location catalog supplies source-backed identities for 484 of
540 ROM areas: 252 map to named article sections and 232 to article-level pages;
56 remain unresolved. The browser renders exact page and section names and
retains raw ROM-name/Zone-ID fallbacks only for unresolved encounter-bearing
areas. It never infers room labels from `rom_name`, guide aliases, prose
locators, or encounter similarity.[^room-identities]

Each independent Bulbapedia-style chart presents Pokémon, a Games group with
Sacred Gold and Storm Silver cells, Location, Levels, and Rate. It has its own
source-styled header/footer and horizontal scroll region. Sources remain in the
scoped API, not visible disclosures. A colored game label means the exact
published row exists; a muted label means no matching row was published, not
impossibility. Merge display rows only when method, exact time family/literal,
species id/form/name, presence versus zero, rates, and complete level sets all
match. Differing facts remain hack-specific. Never sum identical rates across
hacks. Retain split versus all-day separation, partial overlays, level gaps,
forms, and unknown methods/times. Normal encounters precede swarm and sound
method sections within each floor; do not pool their slots. A time header is
local to each chart and appears whenever its source format requires it or any
split-time rate in that chart is unequal or missing. Equal, present
Morning/Day/Night shares may still use one spanning rate cell; missing or
unequal cells remain explicit. The combined projection contains display facts
only, never an unlabeled first-hack source record. Original slots and provenance
stay associated with each dataset and member in API responses and the
single-hack aggregation. Rate values remain integer basis points representing
published slot shares, not encounter frequency; overlay shares are never
normalized.

Headbutt entries appear in the applicable independent location/floor chart,
separated by group A, B, or C divider rows and formatted with the same Pokémon,
Games, Location, Levels, and Rate columns as other encounter rows. Each source
group retains its dataset/member scope. Each source table has six slots with
fixed shares of 50%, 15%, 15%, 10%, 5%, and 5%; rates are conditional shares
within that group, not tree availability or encounter-trigger probability. The
values come from the zone-indexed ROM archive `a/2/5/2`; the shipped `Pokemon
Locations` guide explicitly excludes Headbutt and is not a factual cross-check.
The API retains source provenance. The browser does not display a separate
special-tree category: the Group C divider shows a published
`special_tree_location` without the “Group C” line. That text is part of the
Group C chart's identity, so hacks describing their trees differently keep
separate charts; identical text merges like any other identical fact.

### Location-specific table formatting

The frontend resolves table palettes, headers, method dividers, floor ranges,
and walking labels from the pinned article revision. This catalog changes
presentation only; producer-owned encounter facts and provenance remain
unchanged. Lookup, fallback, and rendering details live in
[Location Table Formatting](location-table-formatting.md).

### Navigation boundary choice

Considered client-side first-identity/version sorting and detail-fetch filtering,
versus a database publication pointer and requested slot-existence metadata.
Choose the latter: unordered histories cannot define publication, and fetching
every detail just to populate a selector adds per-area requests. The pointer is
shared-for-write only in PostgreSQL and updated in one import transaction.
These affordances have one coordinated browser consumer (blast radius) and
occur on every browsing session (bottleneck likelihood); no latency improvement
is claimed. Historical identities and explicit scoped detail remain available,
but the browser deliberately gives up player-selected history browsing.
See [data ownership](data-classification.md) and
[interface entitlement](interface-information-budget.md).

Table artwork and badge palettes are local, documented presentation assets, not
producer facts. Headbutt Location cells use region-matched Johto/Kanto tree
sprites; all source URLs and checksums stay in the local asset manifest.
Provenance stays in the API. Producer limitations below are historical observations,
not newly attested counts.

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

The additive Headbutt detail field reuses these scoped area/page-member routes.
Bottleneck likelihood: selected-location reads may include up to three
six-slot groups per member; one set-based joined projection serves them without
per-slot queries. Blast radius: the wire shape persists with dataset-scoped
facts and the browser is its coordinated consumer; older imported identities
return `null`, while v10 empty groups remain explicit. `special_tree_location`
adds one nullable bounded string (1–256 characters) per Headbutt record; it is
read from the same row as the tree counts, so the query count is unchanged.

The location index and page-detail routes are new public affordances. Bottleneck
likelihood: the index is required for navigation boot and page detail returns
every member table for the selected article, so explicit dataset/hack/revision
scope and a fixed-query read are justified. Blast radius: Atlas's browser is the
coordinated consumer, while persisted location identities and this HTTP contract
outlive one browser build. Neither route promises order beyond producer ordinals,
counts, encounter completeness, or merged cross-hack data.

The public Rust entry points `import_json` and `migrate_database` are package
interfaces shared by the API and import command. Bottleneck likelihood: low;
they run once per import or service startup, not per request. Blast radius:
limited to the Atlas API package's binary callers, which must change together
with either signature.

The browser's canonical-page projection and exact-zone fallback projection are
internal UI/test interfaces. Bottleneck likelihood: one index is needed at
browse boot and selected page detail contains all member tables; selection
loads per page/revision owner rather than per section or member. Blast radius:
the browser and projection tests. Member tables retain independent facts and
rates; shared section membership affects display placement only. A shared
browse-refresh epoch keys publication, index and detail resources: Retry
refreshes all three, and a ready response renders only when its dataset pair,
selection and epoch match current state. Delayed responses cannot replace the
current selection.

# Performance disposition

The design keeps the existing bulk-query, index-only, and PostgreSQL-source-of-
truth decisions available. The area-detail p95 has a 150 ms threshold and a
repeatable benchmark; its recorded receipt uses producer schema v9. Canonical
page detail has a 150 ms local p95 target over a populated page, including
response parsing, but only a one-time producer-schema-v9 observation. The
bounded set-based query must not trade completeness for latency. Neither
observation establishes producer-schema-v10/v11 performance or deployment latency.
No allocation claim is made for SQLx row decoding or Axum JSON serialization.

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
[^room-identities]: Producer-owned v9 room crosswalk and location audit in sibling
  `sgss-data`, at revisions `ea261a0` and `092268a`.
