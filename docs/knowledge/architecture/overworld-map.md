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
outlines project each cell at its map-model ground height and merge only
edge-sharing cells at equal ground height, so height changes can produce
multiple rings for one area. Buildings use the game's model substitution when
the selected model is absent from the area's build list; the wind billboard is
excluded. The renderer freezes the ground texture scroll and field texture
transfer at frame 27, an aesthetic fit rather than a game constant. The
manifest records that frame and basis, substitutions and exclusions, generator
versions, ROM hashes, and hashes/byte counts for each tile and the region file.
Generated ROM intermediates remain under the ignored build directory. Full
prerequisites, command, destructive paths, and validation limits are in the
[asset maintenance runbook](../workflow/overworld-map-assets.md).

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
the existing encounter view remains authoritative. A target without one is
still identified by label, dashed rather than solid outline, and activation
reports that no wild encounters are published without changing the current
selection. Selecting an area choice restyles and frames matching visible
regions; off-screen keyboard focus also pans into view. The map provides one
keyboard stop and label per multi-ring region, Enter/Space activation, pressed
state, selected-region label, and reduced-motion-aware movement. Wheel zoom is
enabled while the map is engaged; on narrow opening views it favors a usable
map height over showing the unreadably small whole image.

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
with game-inspired presentation as described below.

| Option | Useful task | Cost and performance disposition |
| --- | --- | --- |
| Always show Morning/Day/Night columns for the selected area | Discover every published period and decide when to visit; direct side-by-side comparison | No time mode to remember, but every lookup scans the complete period projection. Uses the existing complete detail response. |
| Select Morning/Day/Night and show only that area's matching period | Inspect a chosen period while browsing locations | Other-period-only species are hidden; serial toggling is unsuitable for comparison. Can filter the existing response locally; a time-scoped API would unnecessarily couple presentation to serving and require refetching. |
| Selected-period view plus equally visible Compare all times | Support both lookup and comparison without duplicating maps | Adds one explicit view choice and preserves, but does not give the same initial discoverability as, always-visible comparison. Keeps the existing response and request keys. |

## Decision

Use the third option. Morning, Day, Night and Compare all times are native
radios in one labelled **Encounter time** group inside **Areas & time**. Day is the intentional initial
view, matching the reference's index-1 initial state, **not** the game clock or
a default proven better by user research. The active view is also named above
the detail, including loading/failure states. It persists across area changes
and retries. The map's geography, viewport and publication-based availability
do not depend on time.

The map occupies `100dvh` and the full window width. Supporting windows use the
game-inspired visual framework below rather than a document header consuming
map space. The upper-left panel retains site identity, page name and the active
time outside its disclosure. Area and all four time choices remain native
labelled controls inside it. Zoom/reset, a native-tile-scale percentage (100% is
native resolution), and a text/line-style legend remain visible on the map.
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
Krug chs. 3 and 6 grounds consistent grouping, conventional button shapes,
upper-left identity, explicit page naming and visible current state. Norman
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

The visual framework is a tactical, reversible presentation choice, not an
authentic reproduction of the ROM UI. The map remains the task's **Center Stage**
(Tidwell ch. 4); no decorative event sprites, sound, autonomous animation or
tile recoloring are added. Alternatives were an exact ROM-window/font extraction
(new extraction/asset obligations and tiny-text legibility costs), or keeping
generic browser panels (clear but no requested game-like character). Use
CSS-drawn dialogue-like frames and a licensed retro heading font: no new package,
serving interface, encounter data or ROM dependency.

| Choice | Reference rationale and constraint |
| --- | --- |
| Ivory panels with blue double frames and a small CSS ball emblem | Tidwell ch. 5 **Cultural references** supports a familiar game's emotional register; **Color/Readability** keeps text dark on a plain light surface. Muted chrome stays subordinate to the map; the emblem is decorative, not a map marker. |
| Locally served VT323 for site identity and section headings only | Tidwell ch. 5 **Typography/Readability** permits distinctive identity but warns against display faces in controls and dense text. System type remains on controls, status and source-styled encounter tables. The unmodified font and its SIL OFL license ship together; this is not the original game font. |
| Bevelled buttons, pressed feedback, disclosure arrows and native radio selection | Tidwell ch. 5 **Visual hierarchy** identifies dimensional buttons as action cues; Krug ch. 3 **Make clickability obvious/Conventions** favors native behavior. Focus and selected state remain explicit, not color-only. Transitions are 120 ms and enabled only without reduced-motion preference. |
| Find selected area beside selected-location status, plus Whole map beside zoom | Tidwell ch. 9 **Focus plus context** makes focus and overview reversible; Norman ch. 3 puts the target in the world instead of memory. Reframing uses all selected rings and actual overlay bounds; off-map selections disable the action rather than guessing geometry. |
| Framed datatips with location name and an action/publication qualifier | Tidwell ch. 9 **Datatips** supports small, immediate glimpses without permanent labels everywhere. Hover and keyboard focus expose them; touch activation still selects directly. Labels use text DOM nodes, not HTML interpolation. |
| Grid-flow chrome and compact narrow detail headings, local scrolling for short screens/enlarged text | Tidwell ch. 4 **Alignment/Center Stage** and Krug ch. 3 **Clearly defined areas** ground grouping without overlapping actionable surfaces. Native controls, conventional Area navigation and dismissible detail preserve capability rather than removing it for style. Full-height grid rows prevent unreadable clipped windows; compact headings expose encounter rows without changing the table format. |

R-03 AC-10–AC-12 own the observable checks. The framing state partition is
visible-region selection versus no visible region (interior, loading, empty or
failed index). Whole map and Find change only the viewport; time/detail/selection
remain invariant. Check the overview → focus pair, disabled partition, region
pointer/keyboard/touch actions and bounded layout at desktop, 320 px and enlarged
text. No measured performance or representative-user enjoyment gain is claimed.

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
