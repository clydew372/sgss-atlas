---
type: Architecture
title: Location Table Formatting
description: How pinned Bulbapedia source structure determines location-table presentation without supplying encounter facts.
tags: [architecture, ui, locations, provenance]
status: draft
generated: { by: oh-my-pi/openai-codex-gpt-6-luna, at: 2026-10-12T00:00:00Z }
sources:
  - id: serving-contract
    resource: dataset-ingestion-and-area-serving.md
    title: Dataset ingestion and area serving contract
  - id: table-formats
    resource: "scope: pinned Bulbapedia article inventory; producer-local cache at ~/.cache/sgss-data/references/bulbapedia/articles/inventory.tsv"
    title: Location-specific HeartGold/SoulSilver Catch table formats
  - id: format-catalog
    resource: ../../../src/bulbapediaTableFormats.json
    title: Revision-pinned frontend table-format catalog
  - id: format-derivation
    resource: ../../../scripts/derive-bulbapedia-table-formats.ts
    title: Catalog derivation and offline check
  - id: producer-room-identities
    resource: "scope: sibling sgss-data v9 room crosswalk; mapping commit ea261a0 and current receipt 092268a"
    title: Pinned Bulbapedia room labels correlated to HGSS map resources and ROM zones
  - id: encounter-icon-manifest
    resource: ../../../public/encounter-icons/bulbagarden/manifest.json
    title: Bulbagarden table-artwork sources and checksums
  - id: presentation-assets
    resource: ../../../src/bulbapediaPresentation.json
    title: Local Bulbagarden image and palette presentation metadata
  - id: asset-generator
    resource: ../../../scripts/download-bulbapedia-table-assets.ts
    title: Image provenance and local asset verifier
  - id: maintenance-runbook
    resource: ../workflow/location-table-presentation-assets.md
    title: Presentation catalog and asset maintenance commands
---

# Presentation boundary

The presentation catalog is derived from pinned Bulbapedia article revisions. It
controls table layout only; encounter facts and source provenance remain scoped
producer data. The complete data-serving contract is in the
[dataset ingestion and area serving architecture](dataset-ingestion-and-area-serving.md).

# Pinned source catalog

The [derivation script](../../../scripts/derive-bulbapedia-table-formats.ts)
walks the producer's pinned 143-article inventory, including articles without
HGSS Catch tables.[^table-formats][^format-derivation] It supplements incomplete
raw-HTML snapshots with each revision's wikitext and derives 141 HGSS tables
across 101 pages, resolving 17 location/type palettes through pinned
`Locationcolor` templates. The committed [JSON catalog](../../../src/bulbapediaTableFormats.json)
records source revisions, wikitext hashes, heading coverage, header theme,
time-header flag, and method-divider types.[^format-catalog] This is a frontend
presentation catalog, not a second encounter extractor or dataset schema.

The producer's separate crosswalk supplies canonical page and section
identities; this catalog only styles those identities.[^producer-room-identities]

The frontend presentation catalog and locally served artwork are maintained
separately from producer facts. The exact regeneration commands, cache
prerequisites, and source/checksum limits are in the
[presentation asset maintenance runbook](../workflow/location-table-presentation-assets.md).
The format generator derives from a producer-pinned 143-article inventory and
revision wikitext cache; it writes this presentation catalog, not the producer's
crosswalk or encounter dataset.[^format-derivation]

## Lookup and fallback

Lookup requires matching article page ID and revision. A section leaf heading
selects an exact covered table label, then a qualified floor label; combined
floor headings retain each covered floor. Without a section match, agreeing
themes use the first table's format; mixed themes use the article's own infobox
type. This preserves Mt. Silver Cave's snowy upper mountainside. Johto Safari
Zone's published zone is page-level, not bound to any of its twelve vanilla
subareas: it uses the article's land infobox theme, not a guessed
Peak/Desert/Wetland. Unknown page/revision and no-HGSS-table cases use
`Catch/header`'s road default.

Displayed section headings use the actual floor label when a source section
qualifies that floor with extra text (for example, `1F before rival battle`).
The complete producer heading path remains the section identity and format
lookup input. The `Layout` section label is omitted from all visible table
section paths; the underlying path remains unchanged.

## Rendering

CSS uses resolved dark/medium/light/text colors for borders, frame, header,
footer, and individual method dividers. Method divisions distinguish Surfing,
Fishing, Rock Smash, Swarm, and Special Pokémon. Ground charts come first,
followed by Rock Smash, then Headbutt, then the source-ordered non-water sections,
Surfing, Fishing, and Special Pokémon. Missing source categories use deterministic order;
intra-category chart order stays stable. Overlays remain separate method groups
and their shares are unchanged.
In **Compare all times**, a source format that omits time headings collapses to
one header row only when every split-time row in the rendered table has three
present, equal shares. A missing or unequal share keeps Morning/Day/Night
columns for the whole rendered table; missing comparison cells render as 0%.
The two game columns remain Sacred Gold and Storm Silver.
In a selected-period view, one explicitly named rate column replaces the
three-period layout; source slots are filtered before paired row comparison.
All-day cells retain their share and display an All day qualifier; unknown
time literals remain explicitly named. Complete-source floor grouping remains
unchanged. See the [integrated map/time decision](overworld-map.md#integrated-area-and-time-interaction).
The small, bold, left-justified table footer describes SG/SS cell filling as
publication of a matching row in the current view. A nonmatching game's cell
also carries a visible dash, so applicability does not depend on color. Neither
an unfilled cell nor a dash proves in-game unavailability; rates are slot shares,
not encounter frequency.
This deliberately replaces the vanilla Bulbapedia availability wording; source
styling never establishes SGSS gameplay facts.

`groupFloorTables` compares each member's complete paired visible chart
projection, including ordinary and Headbutt slots, dataset/source states, and
resolved format. It retains original sections and memberships while
representing verified equal floors as one independently rendered, range-labelled
table with its floor/range heading above the table. Section coverage must be
verified. Unresolved guide-block applicability does not invalidate a verified
floor name or change published ROM facts. Only consecutive, identical,
complete, nonempty inspected floors group; B1F immediately precedes 1F.
Floor intervals are dataset-dependent, not a hard-coded vanilla range.
Differences in swarm species, levels, source state or any other complete paired
chart fact keep adjacent floors separate. Member slots, source evidence, and
rates stay separate; grouping only places the original member sections under
one floor-range chart.
Location headings are rendered only when a page has multiple floor/room chart
groups; a lone room keeps its table without a redundant heading. The source
path remains available in the table's accessible label.
Celestial Tower is a layout reference only, never
an SGSS factual or floor-grouping oracle.

Pinned `Catch/entryhs` location parameters supply optional walking labels and
icons. Floor ranges are expanded for format lookup, including ranges inside
`Catch/div`. Ground rows use the actual rendered floor/range and locally served
stairs image; water, rods, and overlays keep their method presentation.
Headbutt Location cells use the locally served Johto or Kanto tree sprite that
matches the area's region; regions without a matching variant retain the text
label without a sprite. The source files and checksums are recorded in the
[Bulbagarden asset manifest](../../../public/encounter-icons/bulbagarden/manifest.json).
Internal producer `cave` methods are not rewritten to make a tower look correct.

# Testability

The revision-keyed JSON catalog and table-format tests define palette, divider,
heading lookup, and fallback behavior. The rendered browser table is the surface
oracle; producer values and provenance remain independently checked through the
scoped API, never inferred from the presentation catalog.

[^table-formats]: Pinned Bulbapedia article inventory and source snapshots.
[^format-derivation]: Catalog derivation script and offline check.
[^format-catalog]: Revision-pinned frontend table-format catalog.
[^producer-room-identities]: Producer-owned v9 room crosswalk and location audit.
