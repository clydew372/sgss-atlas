---
type: Architecture
title: Overworld Map
description: Offline ROM-derived map assets joined to the served location index and browser Area selection.
tags: [architecture, map, assets, ui]
status: draft
generated: { by: oh-my-pi/anthropic-claude-opus-5-5, at: 2026-11-27T00:00:00Z }
sources:
  - id: requirement
    resource: ../requirements/r03-overworld-map.md
    title: R-03 Overworld Map
  - id: decision
    resource: ../decisions/d21-rendered-overworld-vs-bulbapedia-maps.md
    title: Rendered overworld map vs Bulbapedia map images
  - id: builder
    resource: ../../../tools/overworld-map/build.py
    title: Offline map builder
  - id: extractor
    resource: ../../../tools/overworld-map/extract.py
    title: ROM extraction and region eligibility
  - id: browser
    resource: ../../../src/overworld/OverworldMap.tsx
    title: Leaflet map surface
  - id: target-resolution
    resource: ../../../src/locationPages.ts
    title: Region-to-location target resolution
  - id: runbook
    resource: ../workflow/overworld-map-assets.md
    title: Rebuild and validate generated map assets
  - id: atlas-browser
    resource: ../../../src/App.tsx
    title: Shared area and encounter-time selection
  - id: encounter-renderer
    resource: ../../../src/pageCharts.tsx
    title: Selected-period and complete comparison tables
  - id: reference-interaction
    resource: "scope: /home/clydew372/projects/refs/pkmnmap4/public/main.js lines 5-39 and 126-202; functions.js lines 26-37"
    title: Shared mapTime and selected-region encounter panel
  - id: tidwell
    resource: "scope: /mnt/data12/library/books/design/designing-interfaces/chapters/chapter-07.md lines 111-132 and chapter-09.md lines 133-152,240-297"
    title: Designing Interfaces — Two-Panel Selector, Dynamic Queries, coordinated views
  - id: norman
    resource: "scope: /mnt/data12/library/books/design/design-of-everyday-things/chapters/chapter-03.md sections 6, 8, and 9"
    title: The Design of Everyday Things — Knowledge in the Head and in the World
  - id: krug
    resource: "scope: /mnt/data12/library/books/design/dont-make-me-think/chapters/chapter-03.md sections 1-6"
    title: Don't Make Me Think — Billboard Design 101
  - id: tidwell-layout
    resource: "scope: /mnt/data12/library/books/design/designing-interfaces/chapters/chapter-04.md lines 137-149,195-215,315-338"
    title: Designing Interfaces — UI regions, Center Stage and Collapsible Panels
  - id: krug-navigation
    resource: "scope: /mnt/data12/library/books/design/dont-make-me-think/chapters/chapter-06.md lines 144-190,246-286"
    title: Don't Make Me Think — persistent identity, page names and you-are-here
  - id: tidwell-style
    resource: "scope: /mnt/data12/library/books/design/designing-interfaces/chapters/chapter-05.md sections Color, Typography, Readability, Evoking a Feeling"
    title: Designing Interfaces — readability-first visual style and cultural references
  - id: tidwell-exploration
    resource: "scope: /mnt/data12/library/books/design/designing-interfaces/chapters/chapter-09.md sections Navigation and Browsing, Datatips"
    title: Designing Interfaces — focus plus context and lightweight discovery
  - id: retro-font
    resource: https://github.com/google/fonts/tree/main/ofl/vt323
    title: VT323 by Peter Hull, distributed under SIL Open Font License 1.1
  - id: font-license
    resource: ../../../public/fonts/OFL.txt
    title: Locally distributed VT323 copyright and license
  - id: font-binary
    resource: https://fonts.gstatic.com/s/vt323/v18/pxiKyp0ihIEF2hsY.ttf
    title: Unmodified VT323 binary served locally as public/fonts/VT323-Regular.ttf
  - id: minimal-copy
    resource: "scope: /mnt/data12/library/books/design/dont-make-me-think/chapters/chapter-05.md"
    title: Don't Make Me Think — Omit needless words
  - id: reference-outlines
    resource: "scope: /home/clydew372/projects/refs/pkmnmap4/public/main.js lines 162-185"
    title: White 2px dotted selection outline, no fill and invisible unselected borders
  - id: continuity
    resource: "scope: /mnt/data12/library/books/design/designing-interfaces/chapters/chapter-09.md sections Preattentive Variables and Datatips; chapter-05.md sections Composition and Don't rely on color alone"
    title: Continuous aligned shapes, uncluttered contextual labels and redundant state cues
  - id: selection-feedback
    resource: "scope: /mnt/data12/library/books/design/design-of-everyday-things/chapters/chapter-01.md sections Signifiers and Feedback"
    title: Visible action cues and unobtrusive feedback
---

# Start here

* **What the offline builder emits and why:** [Boundary](#boundary), then the
  [asset runbook](../workflow/overworld-map-assets.md) to rebuild.
* **Tile sampling, encoding and zoom levels:** [Crisp raster and zoom levels](#crisp-raster-and-zoom-levels).
* **How a region becomes an Area choice:** [Browser selection contract](#browser-selection-contract).
* **Layout, time view and map chrome:** [Integrated area and time interaction](#integrated-area-and-time-interaction).
* **Outlines and shared region edges:** [Continuous selection boundaries](#continuous-selection-boundaries).
* **Observable obligations:** [R-03](../requirements/r03-overworld-map.md#acceptance).

# Boundary

The map is a read-only presentation surface. An offline tool extracts shared
matrix-0 geometry from both hack ROMs and publishes tiles plus region data; the
browser joins those regions to the served location index. Neither the API nor
the importer opens ROMs. The map does not own location names, encounter facts,
or item/trainer markers.

```mermaid
flowchart LR
  roms[SG + SS ROMs] --> extract[tools/overworld-map/extract.py]
  extract --> geometry[scene_geometry.py]
  geometry --> render[render_gl.py]
  render --> tiles[public/overworld/tiles]
  geometry --> regions[src/overworld/regions.json]
  tiles --> manifest[public/overworld/manifest.json]
  regions --> manifest
  regions --> browser[OverworldMap]
  index[/api/locations per hack/] --> targets[buildRegionTargets]
  targets --> browser
  browser -->|selected choice key| area[Area selector and encounter tables]
```

This architecture owns artifact contents and producer/browser contracts; the
exact command, prerequisites, destructive outputs, and validation limits belong
to the [asset runbook](../workflow/overworld-map-assets.md).

The builder accepts two ROM paths and rejects mismatched required map/field
archives or ARM9 zone-table bytes; it renders one shared map only after this
parity check. It records each region cell's zone-id byte offset and source ROM
hashes in `src/overworld/regions.json`. A region in that artifact is a
non-placeholder matrix-0 zone whose zone-table map type is town or road; every
excluded matrix-0 zone is reported with its reason, including eligible zones
with no matrix cells.

The image uses an orthographic projection at the field camera pitch. Region
boundaries are traced in matrix coordinates before projection: internal
cell edges cancel irrespective of ground height. Each shared matrix corner
uses the mean measured `groundY` of its incident eligible region cells, then
projects and rounds once for every region using that corner. This produces
one outer ring per connected area and exactly matching neighbor edges while
retaining concavities, holes and disconnected components. The corner mean is
a presentation convention, not a terrain measurement: original cell `groundY`,
matrix membership and zone-byte provenance stay unchanged. `regionCornerMethod`
records this distinction in the artifact's camera metadata. Buildings use the
game's model substitution when the selected model is absent from the area's build list; the wind billboard is
excluded. The renderer freezes the ground texture scroll and field texture
transfer at frame 27, an aesthetic fit rather than a game constant. The
manifest records that frame and basis, substitutions and exclusions, generator
versions, ROM hashes, and hashes/byte counts for each tile and the region file.
Generated ROM intermediates remain under the ignored build directory.

## Crisp raster and zoom levels
The current renderer uses one pixel-centred raster sample and nearest texture
lookup. It does not jitter geometry or gather neighboring pixels through
EEVEE's Gaussian film reconstruction. Native zoom 7 tiles use lossless WebP;
reduced levels 0–6 use BOX downsampling and lossy WebP (quality 95, method 6).
The manifest records sampling and `tileEncoding.losslessNativeZoom`; its
`lossless: false` field describes reduced levels, not native tiles.

Leaflet requests viewport XYZ tiles, clamps to native zoom 7, and uses
`image-rendering: pixelated` through zoom 9 (400%). No giant composite is
published to the browser. This preserves the 24064×6656 coordinate system,
256×256 tiles, region JSON and provenance. Native lossless tiles cost more
storage/download than reduced levels; distant views remain compact.

# Browser selection contract

`regions.json` is bundled into typed regions. `buildRegionTargets` joins by
producer `AreaId`, using served page/section labels for mapped locations and
ROM names otherwise. Its target is the eligible location-page choice, raw-zone
choice, or `null`; the map itself never invents a location label. In the browser,
regions appear only after the location index is ready and only when an index
area has a target record. Therefore the offline artifact's region inventory is
not a claim that every polygon is currently visible: a missing area from the
served index has no label or selection and is not drawn.

A target with a choice activates the same selected key as the Area selector, so
the existing encounter view remains authoritative. Selected regions match
pkmnmap4's white 2 px dotted outline (`dashArray: "3"`), opacity 1 and no fill;
unselected regions have opacity 0, including on hover. Publication availability
is communicated in datatips and accessible text, not a permanent solid/dashed
outline distinction. Activation without a target choice reports no published
wild encounters without changing selection. Hover reveals the label/action;
keyboard focus has a separate solid white 3 px cue. Selecting an area choice
restyles and frames matching visible regions; off-screen keyboard focus also
pans into view. The map provides one keyboard stop and label per region,
Enter/Space activation, pressed state, selected-region label, and reduced-motion-aware movement. On narrow opening
views the map favors a usable height over showing the unreadably small whole image.
Each area renders as one compound Leaflet polygon with even-odd fill/hit
semantics, excluding hole interiors and retaining disconnected subpaths.
Ring simplification is disabled so adjacent shared borders cannot diverge
independently at different zoom levels.

The observable user contract and acceptance evidence belong to [R-03](../requirements/r03-overworld-map.md).
Encounter table layout is presentation-only and documented separately in
[Location Table Formatting](location-table-formatting.md); producer encounter
facts and provenance remain in the [serving architecture](dataset-ingestion-and-area-serving.md).

# Integrated area and time interaction

The player selects a place and inspects published encounters for a chosen
period, while retaining comparison. `pkmnmap4` supplies the interaction
precedent: shared time state indexes rates/levels without reloading tiles or
changing region eligibility. Atlas retains producer-bound paired hacks and
floor tables, not vanilla facts, item/entrance layers or icon-only controls.

The reversible design choice and its rationale are summarized here; observable
browser obligations belong to [R-03](../requirements/r03-overworld-map.md).

| Option | Benefit | Cost |
| --- | --- | --- |
| Always show Morning/Day/Night | Direct period comparison | Every lookup scans all periods; uses complete response. |
| Selected period only | Focused lookup | Hides other-period-only species; serial toggling is poor for comparison. |
| Selected period plus All times | Both lookup and comparison | Adds explicit state; keeps existing response and request keys. |

## Decision

Use the third option. Morning, Day, Night and All times are native radios in
one labelled Time group in the header. Day is the intentional initial view,
matching the reference's index-1 state, not game clock or user-research result.
The checked radio shows the active view, a selected-period table names its
period in the rate header, and the view persists across area changes, loading,
failures and retries. Geography, viewport and
publication-based availability do not depend on time.

The window is a grid: one header row above the map, with the encounter panel
as a column beside the map at widths of 70 rem and above and as a row below it
on narrower screens. The header holds site identity, the native labelled Area
selector, the four time radios and the Encounters toggle, so the active time is
always visible without a disclosure. Zoom uses Leaflet's own buttons and a
Whole map reset beside them; wheel zoom is immediately available. Map credits
use Leaflet's attribution control.

Eligible region activation or Area selection opens the encounter panel; the
Encounters toggle, Escape and the skip link open and close it with focus return.
The panel scrolls independently, and on narrow screens it is bounded by 45dvh
while the map keeps at least 12 rem; the page scrolls vertically when chrome and
both minimums do not fit. Closing the panel changes visibility only; the map
remains mounted, preserving pan/zoom, selected area and encounter-time view, and
the freed column or row is returned to the map. Because nothing overlays the
map, framing a selection needs only Leaflet's container bounds: the map
re-measures itself before framing, and fits the selected rings with a fixed
24 px margin when they are outside the view or smaller than a 24 px tap target.

Tidwell ch. 4's **Center Stage** gives the map the largest region; its
**Collapsible Panels** pattern asks that a closed panel return its space to the
main content, which a grid column does and the earlier floating overlay did not.
Its UI-region conventions place global controls in the header. Krug chs. 3 and 5
grounds conventional controls, upper-left identity, visible current state and
omission of redundant prose. Norman ch. 3 grounds the persistent active
time/selection cues, now visible without opening a disclosure. This is a tactical, reversible
browser layout change, with no new serving contract or performance claim.

This applies Tidwell ch. 7's **Two-Panel Selector**: stable context and detail,
only where both panels fit. Ch. 9's **Dynamic Queries** explicitly supports
single-value radios plus an All metavalue; **coordinated views** supports using
the map as the selector for another representation of the same area.
Norman ch. 3 supports visible state rather than remembered modes, but also
exposes the cost of redisplaying hidden information: All times must remain a
peer choice, not an advanced disclosure. Krug ch. 3 supports visually grouping
related map/results and conventional labelled controls, while retaining
conventional navigation alongside spatial navigation.

These are source-grounded design heuristics, not observed usability gains.
Day-first favors time-specific lookup at a discovery cost. If representative
users primarily decide when to visit or overlook other-period species, All times
is the better initial view; this session did not conduct such a user study.

## Minimal map chrome

The locally served VT323 identity is the only display-font accent; all other
chrome uses readable system type. This is a reversible presentation choice, not
an extraction or data change.

| Choice | Reference rationale and constraint |
| --- | --- |
| Header row instead of floating panels | Tidwell ch. 4 UI regions and Collapsible Panels; floating panels covered the map and needed measured padding to keep selections visible. |
| Leaflet zoom buttons and attribution | Krug ch. 3 conventions: the familiar map controls need no learning, and Leaflet maintains their disabled states. |
| No legend, zoom percentage, Locate button or credits disclosure | Krug ch. 5 removes needless words: the selected region keeps its labelled datatip as "you are here", Whole map plus that label replaces Locate, and the percentage described tile scale, not anything a player acts on. |
| No duplicate time or detail summaries | The always-visible time radios and Encounters toggle already show the mode; repeating them above the detail or in a status line was noise. |
| Datatips report regions without encounters | Leaflet opens a region's datatip on hover, focus and tap, so a region without published encounters says so without a separate status message or a change of selection. |
| Off-map note | When the Area selector picks a location with no overworld region, a short note on the map says so instead of leaving the user to search for it. |

R-03 AC-10–AC-13 own the observable checks. Whole map changes only the viewport;
time/detail/selection remain invariant. No measured performance or
representative-user enjoyment gain is claimed.

## Continuous selection boundaries

The single white dotted selection replaces the earlier yellow fill and
permanent availability outlines. pkmnmap4 supplies the exact stroke values;
Krug ch. 3's hierarchy and noise guidance supports letting the geography remain
dominant. Tidwell chs. 5 and 9 grounds continuous, aligned shapes and redundant
selection cues: line texture, pressed state and selected-location text.
Tidwell's Datatips and Norman ch. 1's signifiers/feedback ground the retained
pointer cursor, contextual action labels and explicit keyboard focus.

Shared-corner projection is preferable to a convex hull (which would claim
unrelated cells) or separate height-dependent rectangles (which introduce
gaps and internal seams). A corner mean can shift a boundary away from one
side's measured ground plane at a height step; this is the explicit cost of a
continuous selection partition over the unchanged rendered terrain. These
are design heuristics, not measured usability gains. Borderless resting regions
reduce at-a-glance discovery of click targets; the conventional Areas selector,
hover/focus datatips and persistent selection remain available on pointer,
keyboard and touch. R-03 AC-5 and AC-14 own the checks.

## Consequences and invariants

App owns one local `EncounterTimeView`; it is absent from request keys and map
props. There is no new HTTP interface, cache, schema, extraction or tile
variant. Both alternatives above remain cheap to change at the browser boundary;
no response-latency or memory improvement is claimed.

Complete-source floor grouping precedes time projection. The renderer filters
original split-time slots before combining hack display rows, so games equal
for Day may share a row even if Night differs, and selected levels cannot
borrow another period. Published zero survives; all-day methods remain
labelled All day in selected views.
No matching rows is publication-scoped feedback, not in-game unavailability.
The per-game cell labels likewise describe published rows, not vanilla availability.
All times restores the existing full-period projection and equal-rate colspans.

R-03 AC-7–AC-9 and the [time-view model](../models/area-encounters.md#map-linked-time-view)
own the verification obligations: observe real request/viewport stability,
keyboard transitions, route and multi-floor volume, the desktop side panel and
320 px bounded panel stacking; renderer regressions supplement source/API comparison.

# Testability

* **Inputs:** supply both ROM paths, the apicula executable, and explicit work,
  tile-output, and region-output paths. Extraction fixtures cover format and
  eligibility boundaries without redistributing ROM images.
* **Observations:** the builder's manifest and region artifact expose input
  hashes, exclusions, geometry, and file checksums. The asset checker verifies
  committed bytes; it does not establish source semantics or browser behavior.
* **Reset:** the builder recreates its generated directories. Use isolated
  output paths for an experiment and obtain approval before destructive
  regeneration; the [runbook](../workflow/overworld-map-assets.md) owns those steps.
* **Seams:** extraction, geometry, rendering, tiling, and manifest production
  are offline phases. Browser verification uses served location-index data to
  exercise region visibility and the shared Area selection independently of
  rebuilding ROM-derived assets. [R-03](../requirements/r03-overworld-map.md)
  defines the observable checks.
