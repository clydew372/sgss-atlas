---
type: Architecture
title: Overworld Map
description: Offline ROM-derived map assets joined to the served location index and browser Area selection.
tags: [architecture, map, assets, ui]
status: draft
generated: { by: oh-my-pi/openai-codex-gpt-6-luna, at: 2026-10-12T00:00:00Z }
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
  - id: full-window-reference
    resource: "scope: /home/clydew372/projects/refs/pkmnmap4/public/main.css lines 1-45,97-116 and public/index.html lines 14-39"
    title: Full-window map and compact floating controls with light panels
  - id: tidwell-layout
    resource: "scope: /mnt/data12/library/books/design/designing-interfaces/chapters/chapter-04.md lines 195-215,315-338"
    title: Designing Interfaces — Center Stage and Collapsible Panels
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

# Artifact contract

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
Generated ROM intermediates remain under the ignored build directory. Full
prerequisites, command, destructive paths, and validation limits are in the
[asset maintenance runbook](../workflow/overworld-map-assets.md).

## Crisp raster and zoom levels

The native renderer takes one pixel-centred raster sample with nearest texture
lookup. It does not jitter geometry or gather neighboring pixels through
EEVEE's Gaussian film reconstruction; that old filter blurred texture edges
before the browser could display them. Native zoom 7 tiles use lossless WebP.
Reduced levels 0–6 average the composite with BOX resampling and retain lossy
WebP quality 95, method 6. The manifest records the sampling method and
`tileEncoding.losslessNativeZoom`; `lossless: false` describes other levels.

Leaflet already requests the viewport's XYZ tiles, clamps to native zoom 7,
and uses `image-rendering: pixelated` for magnification through zoom 9 (400%).
No giant composite is published to the browser. This preserves the existing
24064×6656 coordinate system, 256×256 tile size, region JSON and provenance.
The trade-off is larger native downloads/storage in exchange for exact pixels;
distant views continue to request compact reduced-resolution tiles.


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
Enter/Space activation, pressed state, selected-region label, and reduced-motion-aware movement. Wheel zoom is
enabled while the map is engaged; on narrow opening views it favors a usable
map height over showing the unreadably small whole image.
Each area renders as one compound Leaflet polygon with even-odd fill/hit
semantics, excluding hole interiors and retaining disconnected subpaths.
Ring simplification is disabled so adjacent shared borders cannot diverge
independently at different zoom levels.

The observable user contract and acceptance evidence belong to [R-03](../requirements/r03-overworld-map.md).
Encounter table layout is presentation-only and documented separately in
[Location Table Formatting](location-table-formatting.md); producer encounter
facts and provenance remain in the [serving architecture](dataset-ingestion-and-area-serving.md).

# Integrated area and time interaction

## Context and options

The player's task is to select a place and inspect what is published for a
chosen encounter period, while retaining the ability to compare periods.
`pkmnmap4` provides the useful interaction precedent: one geographic map,
selected-region detail, and shared time state indexing time-dependent rates and
levels. Its time functions do not reload tiles or change region eligibility.
Atlas retains its producer-bound paired hacks and floor tables instead of
adopting that reference's vanilla facts, item/entrance layers, or icon-only
time controls. The full-window layout retains its floating-control arrangement,
with minimal presentation as described below.

| Option | Useful task | Cost and performance disposition |
| --- | --- | --- |
| Always show Morning/Day/Night columns for the selected area | Discover every published period and decide when to visit; direct side-by-side comparison | No time mode to remember, but every lookup scans the complete period projection. Uses the existing complete detail response. |
| Select Morning/Day/Night and show only that area's matching period | Inspect a chosen period while browsing locations | Other-period-only species are hidden; serial toggling is unsuitable for comparison. Can filter the existing response locally; a time-scoped API would unnecessarily couple presentation to serving and require refetching. |
| Selected-period view plus equally visible Compare all times | Support both lookup and comparison without duplicating maps | Adds one explicit view choice and preserves, but does not give the same initial discoverability as, always-visible comparison. Keeps the existing response and request keys. |

## Decision

Use the third option. Morning, Day, Night and All times are native
radios in one labelled **Time** group inside **Areas**. Day is the intentional initial
view, matching the reference's index-1 initial state, **not** the game clock or
a default proven better by user research. The active view is also named above
the detail, including loading/failure states. It persists across area changes
and retries. The map's geography, viewport and publication-based availability
do not depend on time.

The map occupies `100dvh` and the full window width. Supporting windows use the
minimal visual framework below rather than a document header consuming map
space. The upper-left panel retains site identity and names the active time in
the Areas disclosure button. Area and all four time choices remain native
labelled controls inside it. Zoom/reset, a native-tile-scale percentage (100% is
native resolution), and a white-dotted Selected swatch remain visible on the map.
Wheel zoom is immediately available.

Eligible region activation or Area selection opens the encounter panel; its
explicit toggle, Escape and the skip link support opening/closing and focus
return. The right-side desktop panel scrolls independently. At widths below
70 rem, it stacks above the legend/status at the bottom of the same full-window
map. Navigation and zoom controls participate in grid flow at all widths, so
opening the browse window never covers the toolbar. On narrow screens the
detail height is bounded by 28dvh with a compact heading; tables scroll locally.
Short screens and enlarged text can scroll intact chrome locally over a fixed
viewport map canvas instead of overlapping controls. The document remains
viewport-sized, and the grid reserves a minimum map-space row between controls
and detail.
Closing panels changes visibility only; the map remains mounted, preserving
pan/zoom, selected area and encounter-time view. Selection framing reserves the
detail's expanded height before async tables arrive and leaves pan-bound space
for edge regions to remain visible above/beside the overlay.

Tidwell ch. 4's **Center Stage** prioritizes the geographic task; **Collapsible
Panels** makes secondary controls/detail reclaimable without removing capability.
Krug chs. 3 and 5 grounds consistent grouping, conventional button shapes,
upper-left identity, visible current state and omission of redundant prose. Norman
ch. 3 grounds the persistent active time/selection cues; the disclosure costs
one click but does not hide the chosen mode. This is a tactical, reversible
browser layout change, with no new serving contract or performance claim.

This applies Tidwell ch. 7's **Two-Panel Selector**: stable context and detail,
only where both panels fit. Ch. 9's **Dynamic Queries** explicitly supports
single-value radios plus an All metavalue; **coordinated views** supports using
the map as the selector for another representation of the same area.
Norman ch. 3 supports visible state rather than remembered modes, but also
exposes the cost of redisplaying hidden information: Compare must remain a
peer choice, not an advanced disclosure. Krug ch. 3 supports visually grouping
related map/results and conventional labelled controls, while retaining
conventional navigation alongside spatial navigation.

These are source-grounded design heuristics, not observed usability gains.
Day-first favors time-specific lookup at a discovery cost. If representative
users primarily decide when to visit or overlook other-period species, Compare
is the better initial view; this session did not conduct such a user study.

## Game-inspired exploration chrome

The latest minimal-text request supersedes the earlier double frames, decorative
ball emblem, bevels and repeated retro section headings. The map remains
**Center Stage** (Tidwell ch. 4); the locally served VT323 identity is the only
remaining display-font accent. All other chrome uses readable system type.
This is a reversible presentation choice, not an extraction or data change.

| Choice | Reference rationale and constraint |
| --- | --- |
| White single-border panels and flat, native controls | Krug ch. 3 keeps conventional clickability while reducing competing visual noise; focus, disclosure arrows and native radio selection remain explicit. |
| Site identity plus Areas and active time in one header row | Norman ch. 3 keeps the mode in the world; Krug ch. 5 removes the redundant Interactive map title and separate time line. |
| Selected location plus active time above detail tables | No repeated Wild Pokémon or area heading; source-formatted table structure and publication/rate qualifiers remain intact. |
| Whole map beside zoom; Locate beside selected-location status | Focus and overview remain reversible. Reframing uses all selected rings and actual overlay bounds; off-map selections disable Locate. |
| Concise legend, datatips and publication-scoped feedback | Remove gesture instructions and duplicate detail-action text, not the distinction between unpublished data and gameplay absence. When detail is closed, the selected-location status itself reopens it. |
| Native info disclosure for map credits inside the legend panel | Credits retain the map-data attribution and Leaflet link without persistent prose or a fixed attribution strip behind narrow-screen controls; open content scrolls with the panel. |
| Grid-flow chrome and local scrolling | Compact panels preserve conventional Area navigation, keyboard focus, dismissible detail and table scrolling at desktop, 320 px and enlarged text. |

R-03 AC-10–AC-13 own the observable checks. The framing state partition is
visible-region selection versus no visible region (interior, loading, empty or
failed index). Whole map and Locate change only the viewport; time/detail/selection
remain invariant. Check the overview → focus pair, disabled partition, region
pointer/keyboard/touch actions and bounded layout at desktop, 320 px and enlarged
text. No measured performance or representative-user enjoyment gain is claimed.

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
labelled All day in selected views; unknown literals retain their own text.
No matching rows is publication-scoped feedback, not in-game unavailability.
The game-cell legend likewise describes published rows, not vanilla availability.
Compare restores the existing full-period projection and equal-rate colspans.

R-03 AC-7–AC-9 and the [time-view model](../models/area-encounters.md#map-linked-time-view)
own the verification obligations: observe real request/viewport stability,
keyboard transitions, route and multi-floor volume, desktop overlays and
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
