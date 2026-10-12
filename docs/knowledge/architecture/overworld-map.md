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
