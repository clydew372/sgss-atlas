---
type: Architecture
title: Location Table Formatting
description: How the browser lays out location encounter tables from scoped producer facts, with one uniform table style.
status: draft
generated: { by: oh-my-pi/anthropic-claude-opus-5-5, at: 2026-11-27T00:00:00Z }
sources:
  - { id: charts, resource: ../../../src/pageCharts.tsx }
  - { id: floors, resource: ../../../src/floorTables.ts }
  - { id: methods, resource: ../../../src/encounterMethods.ts }
  - { id: design, resource: "scope: workstation design corpus; Krug, Don't Make Me Think ch. 3 and 5; Tidwell, Designing Interfaces ch. 9" }
---

# Rendering

Every location table has one layout and style; the browser arranges scoped
producer facts and never changes them. Each row names the species (with its
local menu sprite), the games that publish it, its method in the Location
column, levels and rate. Methods follow one order on every page: Grass, Cave,
Building, Rock Smash, Headbutt Groups A–C, Surfing, the three rods, then Swarm
and radio overlays; unknown codes follow in code-point order under their own
code. Overlays keep their partial shares, explained in a title.

Section headings use the floor label when the producer heading qualifies it
(`1F before rival battle`); the full heading path stays the identity and the
table's accessible label, and the `Layout` wrapper is not shown.

In **All times**, the Morning/Day/Night header row appears only when some
split-time row has a missing or unequal share; three equal present shares
(including zero) collapse into one `colspan=3` cell, compared as integers, and
missing cells render as 0%. A selected period uses one named rate column. A
game cell without a matching row also carries a dash, so meaning never depends
on colour. Cells use `scope` row and column headers.

# Floor grouping

`groupFloorTables` gives each visible floor its own table with the heading
above it. Consecutive verified floors share one range-labelled table only when
their tables are complete, nonempty and inspected, and their paired visible
charts (ordinary and Headbutt) and source states are identical; B1F immediately
precedes 1F. Gaps, differences and missing, empty or uninspected tables stay
separate. Grouping never pools slots, rates or provenance.

# Removed per-article styling

Atlas once copied each Bulbapedia article's table: a 5,497-line catalog of 141
tables with per-location colours, method divider rows, type-colour badges and
tree sprites. None of it carried a fact, and it made like data look different:
hue is preattentive (Tidwell ch. 9) and the repeated labels were noise (Krug
ch. 3, 5). It was deleted with its scripts and assets.

# Testability

Table and floor-grouping unit tests pin rows, order, labels, the time-row rule
and grouping. The rendered browser table is the surface oracle; facts are
checked separately against the scoped API.
