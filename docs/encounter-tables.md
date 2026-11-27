# Encounter tables

This page explains how the browser lays out encounter tables. The rules they
must satisfy are in [R-02](requirements.md#r-02-area-encounters) and
[R-03](requirements.md#r-03-overworld-map-and-time-view). The browser arranges
scoped producer facts and never changes them.

| Module | Role |
| --- | --- |
| `src/encounterCharts.ts` | Turns one hack's slots into chart rows, then pairs rows across hacks. |
| `src/floorTables.ts` | Groups a page's sections into one table per floor or floor range. |
| `src/encounterSections.ts` | Orders page members and tables and words their feedback messages. |
| `src/encounterMethods.ts` | Method names and their fixed display order. |
| `src/pageCharts.tsx` | Renders tables, rate cells and headings. |

## Rows and columns

Every table has one layout and one style. A row names the species, with its
menu sprite, then the games that publish it, the method in the Location
column, the levels and the rate.

Methods appear in one order on every page: Grass, Cave, Building, Rock Smash,
Headbutt Groups A to C, Surfing, the three rods, then the Swarm and radio
overlays. Unknown method codes follow in code-point order under their raw
code. Overlays keep their partial shares, and a title on the cell explains
them.

A section heading uses the floor label when the producer's heading qualifies
it, such as `1F before rival battle`. The full heading path stays the
section's identity and the table's accessible label. The `Layout` wrapper
heading is not shown.

## Rate cells

With **All times** selected, the Morning, Day and Night header row appears
only when some split-time row has a missing or unequal share. Three present,
equal shares (zero included) collapse into one cell that spans the three
columns. Shares are compared as integers, and a missing cell renders as 0%.
With one period selected, the table has one named rate column instead.

A game cell for a game without a matching row also shows a dash, so the
meaning never depends on color alone. Header cells carry `scope` for row and
column headers.

## Floor grouping

`groupFloorTables` gives each visible floor its own table, with the heading
above it. Consecutive floors share one table, labelled with the range, only
when all of these hold:

* each floor's tables are complete, nonempty and inspected;
* their paired charts, ordinary and Headbutt, are identical; and
* their source states are identical.

B1F counts as immediately before 1F. A gap, a difference, or a missing, empty
or uninspected table keeps floors apart. Grouping never pools slots, rates or
provenance.

## Why the tables look alike

Atlas once copied each Bulbapedia article's table styling: a 5,497-line
catalog of 141 tables with per-location colors, method divider rows,
type-color badges and tree sprites. None of it carried a fact, and it made
alike data look different. Hue is preattentive, so a reader sees a color
change as a meaning change (Tidwell, *Designing Interfaces*, ch. 9), and the
repeated labels were noise (Krug, *Don't Make Me Think*, ch. 3 and 5). It was
deleted along with its scripts and assets.

## Tests

Unit tests in `src/*.test.ts` pin rows, method order, labels, the time-row rule
and floor grouping. The rendered table in a running browser is the oracle for
what the user sees; facts are checked separately against the scoped API.
