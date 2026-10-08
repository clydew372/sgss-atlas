---
type: Architecture
title: Overworld Map
description: Offline render of the matrix-0 overworld into a tile pyramid and region outlines, and the browser map that turns a region into an Area selection.
tags: [architecture, map, assets, ui]
status: draft
generated: { by: oh-my-pi/anthropic-claude, at: 2026-10-07T00:00:00Z }
sources:
  - id: requirement
    resource: ../requirements/r03-overworld-map.md
    title: R-03 Overworld Map
  - id: decision
    resource: ../decisions/d21-rendered-overworld-vs-bulbapedia-maps.md
    title: Rendered overworld map vs Bulbapedia map images
---

# Shape

```mermaid
flowchart LR
  roms[Sacred Gold + Storm Silver ROMs] --> extract[tools/overworld-map extract.py]
  extract --> convert[apicula NSBMD/NSBTX to glTF]
  convert --> render[GPU orthographic render, render_gl.py]
  render --> tiles[public/overworld/tiles]
  render --> regions[src/overworld/regions.json]
  tiles --> manifest[public/overworld/manifest.json]
  regions --> manifest
  regions --> map[OverworldMap]
  index[/api/locations per hack/] --> targets[buildRegionTargets]
  targets --> map
  map -->|setSelectedKey| selector[Area selector and encounter tables]
```

# Builder

`tools/overworld-map/` is an offline, manually run tool. It reads both hack
ROMs, refuses to continue unless the nine map and field-animation archives and
the ARM9 zone table are byte-identical between them, and renders once. Inputs
per matrix-0 cell: the zone id, height byte, and land-data member from `a/0/4/1`
member 0; the zone record's area-data id, matrix id, and map type from the ARM9
zone table; the map model and building list from `a/0/6/5`; texture packs and
ground animation through `a/0/4/2` into `a/0/4/4`, `a/0/7/0`, and `a/1/4/0`;
building models from `a/0/4/0`.

Water edges are drawn by the field's texture animations, not by static
textures. The builder freezes both at one field frame: the ground texture-SRT
scroll (`a/1/4/0`) becomes glTF texture offsets, and the VRAM texture transfer
(`a/1/3/9`) overwrites the animated texels in each map texture pack. Without
this, the wave strip sits at an offset the game never shows, and a blue band
appears inside the sand. As in the game, one ground animation is bound to every
cell. The exceptions are the range-out filler members the game leaves
unanimated; animated sea filler stays in phase with town water. The frame
(27) is an aesthetic fit to a reference screenshot, not a game constant.
The manifest records the frame, its basis, and every resolved value.

The camera is orthographic at the default field-camera pitch, 1 px per world
unit (16 px per tile). Image coordinates are `x = X` and
`y = Z·sin p − Y·cos p + yOffset`, recorded in `regions.json` with `yOffset`.
Overworld ground height lives in each map model, not in the matrix height byte
(0 for every region cell). Each cell's `groundY` is the area-weighted mode of
the height of its map model's near-horizontal faces; region outlines project
each cell's rectangle at that height and merge edge-sharing cells of equal
`groundY`, so a region on several ground levels has several rings.
A region exists only for a non-placeholder zone (zone 0 is the border filler)
whose zone-table matrix id is 0 and whose map type is town or road; the
builder lists every other matrix-0 zone, including those with no cells, with
its reason. Buildings follow the game: no rotation, no matrix-height offset,
and a model missing from the area's build list is drawn as model 0. The
wind-effect billboard model is omitted. Substitutions and omissions are
recorded in the manifest.

Rendering is a purpose-built OpenGL pass ([d22](../decisions/d22-purpose-built-gl-renderer-vs-blender-eevee.md)):
`scene_geometry.py` computes the layout without a renderer, and `render_gl.py`
rasterizes the scene with EEVEE's sampling, film filter, and save dither, so
99.25% of pixels equal the last EEVEE render. The dark gaps previously listed
as residue were EEVEE artifacts and are gone. Their cause was coplanar
overhanging tree billboards of neighbouring cells: EEVEE drew an alpha-clipped
texel of one cell as black over the other.

Outputs are a WebP XYZ pyramid (256 px tiles, levels 0 to `maxNativeZoom`),
`src/overworld/regions.json` (image size, camera, ROM SHA-1s, matrix and zone
table origins, cells with their zone-id byte offsets, outlines), and
`public/overworld/manifest.json` with generator versions and the SHA-256 of
every tile and of `regions.json`. Raw ROM data and intermediates stay in the
ignored `tools/overworld-map/build/`.

# Browser

`regions.json` is bundled and decoded at module load (`src/overworld/regions.ts`)
into typed, readonly regions; malformed artifacts fail the build's tests rather
than rendering wrong outlines. `buildRegionTargets` joins each area id with the
served location index in hack order: the label is the mapped page title (plus
its section heading when section-level) or the ROM name, and the target is the
eligible page choice, the raw-zone choice, or none. The map never names a
location itself.

`OverworldMap` owns one Leaflet `CRS.Simple` map. Region polygons are built once
per target set and only restyled on selection, so a focused region keeps focus
when activated. Every region always shows a faint outline, solid when it has
published encounters and dashed when not, with a legend above the map; a
multi-ring region has one label and one keyboard stop. A region with a target
calls the same `setSelectedKey` as the Area selector; one without a target
reports that no wild encounters are published and which location is still
shown. A selection change that did not come from the initial default frames
the selected regions when they are off-screen or narrower than 24 px; keyboard
focus pans an off-screen region into view. Wheel zoom is enabled only after the
map is clicked or focused. On narrow screens the map opens filling its height
rather than showing the whole, unreadably small, map.

# Testability

* **Builder:** deterministic for fixed ROMs, tool versions, GPU, and driver
  (both recorded in the manifest); the manifest makes any regenerated
  difference visible, and `bun run scripts/check-overworld-assets.ts` fails on
  missing, extra, or changed files. Region provenance (zone-id byte offsets) is
  checkable against the ROM. The `tools/overworld-map/tests` unit suite (run by
  `scripts/verify.sh`, no ROM or GPU) pins outline merging, ground-height
  voting, image extent, glTF axis and skinning placement, and the byte
  conversions and film sample table that decide output pixels.
* **Decoder and targets:** pure functions over JSON and the location index;
  `src/overworld/regions.test.ts` pins the rejection boundary (short rings,
  a zone offset that addresses another cell, a cell beyond the matrix) and
  `src/locationPages.test.ts` the page, raw-zone, and no-encounter target cases.
* **Map surface:** verified in the running browser per
  [d10](../decisions/d10-ui-heuristics-vs-real-surface.md): pointer and keyboard
  activation, selector-to-map sync, no-encounter status, reset, and 320 px
  layout.
