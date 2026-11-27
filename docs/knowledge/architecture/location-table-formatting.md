---
type: Architecture
title: Location Table Formatting
description: How the browser lays out location encounter tables from scoped producer facts, with one uniform table style.
tags: [architecture, ui, locations, provenance]
status: draft
generated: { by: oh-my-pi/openai-codex-gpt-6-luna, at: 2026-10-12T00:00:00Z }
sources:
  - id: serving-contract
    resource: dataset-ingestion-and-area-serving.md
    title: Dataset ingestion and area serving contract
  - id: producer-room-identities
    resource: "scope: sibling sgss-data v9 room crosswalk; mapping commit ea261a0 and current receipt 092268a"
    title: Pinned Bulbapedia room labels correlated to HGSS map resources and ROM zones
  - id: krug-noise
    resource: "scope: workstation design corpus at /mnt/data12/library/books/design/dont-make-me-think"
    title: Krug, Don't Make Me Think, ch. 3 — keep the noise down; ch. 5 — omit needless words
  - id: tidwell-visual
    resource: "scope: workstation design corpus at /mnt/data12/library/books/design/designing-interfaces"
    title: Tidwell, Designing Interfaces, ch. 9 — preattentive variables and visual consistency
  - id: maintenance-runbook
    resource: ../workflow/location-table-presentation-assets.md
    title: Pokémon sprite maintenance commands
---

# Presentation boundary

Every location table has one layout and one style. Encounter facts and source
provenance remain scoped producer data; the browser only arranges them. The
complete data-serving contract is in the
[dataset ingestion and area serving architecture](dataset-ingestion-and-area-serving.md).
The producer's crosswalk supplies canonical page and section identities.[^producer-room-identities]

Displayed section headings use the actual floor label when a source section adds
qualifying text (for example, `1F before rival battle`). The full producer
heading path remains the section identity; the `Layout` label is omitted from
visible paths.

# Rendering

Each row names its species (with its locally served menu sprite), the games that
publish it, its method in the Location column, its levels, and its rate. Methods
use one fixed order on every page: Grass, Cave, Building, Rock Smash, Headbutt
Groups A–C, Surfing, the three rods, then the Swarm and radio overlays; unknown
source codes follow in code-point order and render as their source code.
Overlays keep their unchanged shares and a title explaining that they are
partial replacement shares. Headbutt rows show `Group A` or `Group B`; Group C
shows the producer's special-tree location, if published, instead of its label.

In **Compare all times**, the Morning/Day/Night header row appears only when a
split-time row in the table has a missing or unequal share; otherwise each such
row shows one shared cell. Missing comparison cells render as 0%. In a
selected-period view, one explicitly named rate column replaces the three-period
layout; source slots are filtered before paired row comparison. All-day cells
retain their share and display an All day qualifier; unknown time literals
remain explicitly named. See the
[integrated map/time decision](overworld-map.md#integrated-area-and-time-interaction).

The table footer describes SG/SS cell filling as publication of a matching row
in the current view. A nonmatching game's cell also carries a visible dash, so
applicability does not depend on color. Neither an unfilled cell nor a dash
proves in-game unavailability; rates are slot shares, not encounter frequency.
Tables are simple: one header row of columns, plus the optional time row, and a
row header per species, so `scope` alone associates every cell with its headers.

`groupFloorTables` compares each member's complete paired visible chart
projection, including ordinary and Headbutt slots, dataset owners, guide scope,
and source states. It retains original sections and memberships while
representing verified equal floors as one independently rendered, range-labelled
table with its floor/range heading above the table. Section coverage must be
verified. Unresolved guide-block applicability does not invalidate a verified
floor name or change published ROM facts. Only consecutive, identical,
complete, nonempty inspected floors group; B1F immediately precedes 1F.
Floor intervals are dataset-dependent, not a hard-coded vanilla range.
Member slots, source evidence, and rates stay separate; grouping only places the
original member sections under one floor-range chart. Location headings are
rendered only when a page has multiple floor/room chart groups; the source path
remains available in the table's accessible label.

# Removed per-article styling

Atlas formerly reproduced each pinned Bulbapedia article's table: a
revision-keyed catalog of 141 tables chose per-location colour themes, method
divider rows, walking labels and stairs icons; species cells carried type-colour
badges; Headbutt cells a Johto/Kanto tree sprite. It was removed because none of
it carried an encounter fact, and it made like data look different:

* Colour hue is preattentive, and things that look alike are read as related.[^tidwell-visual]
  A per-location palette made one kind of table look like many kinds, and
  type-colour badges drew the eye to species type, which the table does not
  state or need.
* Divider rows repeated the Location column's method label as a second,
  shouting header; the tree sprite repeated the `Headbutt` text. Unneeded
  emphasis and repetition are noise.[^krug-noise]
* One method order for every page replaces article-dependent ordering, so a
  method sits in the same place in every table.

Removing them deleted the derivation and asset scripts, the 5,497-line catalog,
the palette metadata and the icon files.

# Testability

Table and floor-grouping tests define rows, order, labels, the time-row rule,
and grouping. The rendered browser table is the surface oracle; producer values
and provenance remain independently checked through the scoped API.

[^producer-room-identities]: Producer-owned v9 room crosswalk and location audit.
[^krug-noise]: Krug, ch. 3 "Keep the noise down to a dull roar" and ch. 5 "Omit needless words".
[^tidwell-visual]: Tidwell, ch. 9 "Preattentive Variables".
