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
  - id: producer-room-identities
    resource: "scope: sibling sgss-data v9 room crosswalk; mapping commit ea261a0 and current receipt 092268a"
    title: "Pinned Bulbapedia room labels correlated to HGSS map resources and ROM zones"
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

Import reads the complete producer-supported input (currently schema v9) and calls `Dataset::parse`, then
`conformance::attest`, which validates every published family, including
`area_connections`, `battle_occurrences`, and `item_acquisitions`. Atlas persists
the area/encounter slice and normalized location catalog/page/section/membership
projection; other families do not create Atlas tables or API surfaces. Both checks
finish before any publication transaction begins.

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
  calculated by slot existence. Zero-share slots count; a table marker without
  slots does not.
* `GET /api/areas/{id}?dataset_id=<uuid>&hack=<hack>&fields=slots` — exact ROM
  zone name, map members, tagged location/encounter states, area provenance, and
  `encounters`. `encounters` is `null` when no encounter record was published;
  otherwise it includes source slots and record provenance.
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
non-mapped slot-bearing zones. Selecting a page loads its complete page detail
and presents encounter-table entries inside one unified location encounter
table, with one outer header/footer and one horizontal scroll region. Mapped
members whose encounter source is explicitly `no_table` are omitted from the
display; unresolved sources and listed tables with no slots retain their
distinct feedback when a member table is present. Verified consecutive numeric
floors with exact-identical display charts may share an internal range-labelled
section showing actual coverage. Other floor/range/member sections remain
identifiable inside that same table only when they contain a visible member
table. Floors and sections with no visible encounter-table entries are omitted
rather than rendered as empty headings or “not published” placeholders. Each
floor presents normal encounters first, then separately identified swarm/sound
methods. All source-zone slots, rates, and provenance remain associated with
their independent dataset/member; the unified presentation does not
concatenate them. Differing facts and unresolved, published-empty, or
uninspected sources retain their own internal sections and feedback. Raw
fallback labels retain the ROM name and zone ID. This is a display-only change;
there is no API or persistence change.

The producer's v9 crosswalk now supplies source-backed identities for 484 of 540
ROM areas: 252 map to named article sections and 232 to article-level pages; 56
remain unresolved. The browser renders the exact page and section names from
those identities and retains raw ROM-name/Zone-ID fallbacks only for unresolved
encounter-bearing areas. It never infers room labels from `rom_name`, guide
aliases, prose locators, or encounter similarity.[^room-identities]

One Bulbapedia-style location table presents Pokémon, a Games group with Sacred
Gold and Storm Silver cells, Location, Levels, and Rate. It has one source-styled
outer header and footer, and one horizontal scroll region per selected page.
Sources remain in the scoped API, not visible disclosures. A colored game label
means the exact published row exists; a muted label means no matching row was
published, not impossibility. Merge display rows only when method, exact time
family/literal, species id/form/name, presence versus zero, rates, and complete
level sets all match. Differing facts remain hack-specific. Never sum identical
rates across hacks. Retain split versus all-day separation, partial overlays,
level gaps, forms, and unknown methods/times. Normal encounters precede swarm
and sound method sections within each floor; do not pool their slots. A single
table-wide time header covers all internal sections whenever any split-time rate
is unequal or missing. Equal, present Morning/Day/Night shares may still use
one spanning rate cell; missing or unequal cells remain explicit. The combined
projection contains display facts only, never an unlabeled first-hack source
record. Original slots and provenance stay associated with each dataset and
member in API responses and the single-hack aggregation.
Rate values remain integer basis points representing published slot shares, not
encounter frequency; overlay shares are never normalized.

### Location-specific table formatting

`scripts/derive-bulbapedia-table-formats.ts` walks the producer's complete pinned
143-article inventory, including explicit entries for articles without HGSS
Catch tables. It supplements incomplete raw-HTML snapshots with the exact
revision's wikitext and derives 141 HGSS tables across 101 pages, resolving
17 location/type palettes through pinned `Locationcolor` templates. The
committed JSON records source revisions, wikitext hashes, heading coverage,
header theme, time-header flag, and method-divider types. This is a frontend
presentation catalog, not a competing encounter extractor or dataset schema.

Lookup requires matching page ID and revision. A section's leaf heading selects
an exact covered table label, then a qualified floor label; combined floor
headings retain each covered floor. Without a section match, agreeing themes
use the first table's format; mixed themes use the article's own infobox type.
This preserves Mt. Silver Cave's snowy upper mountainside. Johto Safari Zone's
published zone is page-level, not bound to any of its twelve vanilla subareas:
it uses the article's land infobox theme, not a guessed Peak/Desert/Wetland.
Unknown page/revision and no-HGSS-table cases use `Catch/header`'s road default.

CSS uses the resolved dark/medium/light/text colors for borders, frame, header,
footer and individual method dividers. Method divisions distinguish Surfing,
Fishing, Rock Smash, Swarm and Special Pokémon. Existing chart groups follow the
selected table's source divider sequence; missing source categories append in
deterministic order and intra-category chart order stays stable. Overlays remain
separate method groups and their shares are unchanged. A source omitting time
headings may use one header row only when all displayed split rows have three
equal, present shares. If any split-time cell anywhere in the unified table is
missing or unequal, keep one table-wide time header and exact cells for every
section. The two game columns remain SG/SS; vanilla availability legend text is
not copied because absence means no matching published row, not impossibility.
The lookup/palette exports have one coordinated frontend consumer, low bottleneck
likelihood (in-memory presentation only), and frontend-only blast radius; no
HTTP or persistence interface changes.

`groupFloorTables` compares each member's complete paired display projection,
dataset/source states and resolved format, retaining original sections and
memberships while representing verified equal floors as one internal
range-labelled section. Section coverage must be verified; unresolved
guide-block applicability does not invalidate a verified floor name or change
its published ROM facts. Ranges cover only consecutive, equal floors. Bell Tower
therefore renders 2F–3F, 4F–5F, 6F, 7F–9F and 10F as internal sections of one
location table, not vanilla's single 2F–10F display: 5F/6F swarm species and
9F/10F levels differ. Celestial Tower is a layout reference only, never an SGSS
factual or floor-grouping oracle.

Pinned `Catch/entryhs` location parameters supply optional walking labels/icons.
Floor ranges are expanded for format lookup, including ranges inside `Catch/div`.
Ground rows use the actual rendered floor/range and locally served stairs image;
water, rods and overlays keep their method presentation. Internal producer
`cave` methods are not rewritten to make a tower look correct. The added icon
uses the existing asset manifest/checksum workflow. Floor grouping and walking
metadata have one coordinated frontend consumer, low bottleneck likelihood
and frontend-only blast radius; no HTTP, schema or source-provenance cutover.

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
truth decisions available. Area-detail p95 is budgeted at 150 ms end-to-end.
Canonical page detail uses the same 150 ms local p95 ceiling over a populated
page, including response parsing; the bounded set-based query must not trade
completeness for latency. Timing is a workstation observation, not a deployment
guarantee. No allocation claim is made for SQLx row decoding or Axum JSON
serialization.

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
