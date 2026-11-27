---
type: Architecture
title: Overworld Map
description: Offline ROM-derived map assets joined to the served location index and browser Area selection.
status: draft
generated: { by: oh-my-pi/anthropic-claude-opus-5-5, at: 2026-11-27T00:00:00Z }
sources:
  - { id: builder, resource: ../../../tools/overworld-map/build.py }
  - { id: extractor, resource: ../../../tools/overworld-map/extract.py }
  - { id: geometry, resource: ../../../tools/overworld-map/scene_geometry.py }
  - { id: renderer, resource: ../../../tools/overworld-map/render_gl.py }
  - { id: map, resource: ../../../src/overworld/OverworldMap.tsx }
  - { id: targets, resource: ../../../src/locationPages.ts }
  - { id: app, resource: ../../../src/App.tsx }
  - { id: font-license, resource: ../../../public/fonts/OFL.txt }
  - { id: design, resource: "scope: workstation design corpus; Tidwell, Designing Interfaces ch. 4, 5, 7, 9; Norman, Design of Everyday Things ch. 1, 3; Krug, Don't Make Me Think ch. 3, 5, 6" }
---

# Offline builder

The map is read-only presentation. `tools/overworld-map/` is Atlas's only ROM
reader; the API and importer never open ROMs, and the map owns no names or
encounter facts. Commands are in [Presentation Asset Maintenance](../workflow/presentation-assets.md).

`extract.py` takes both ROMs and refuses to continue unless their map/field
archives and ARM9 zone tables are byte-identical, so one render serves both.
`scene_geometry.py` loads apicula glTF for matrix-0 maps and placed buildings
(substituting the game's fallback model when one is missing; the wind billboard
is excluded). `render_gl.py` rasterizes 2048 px chunks with moderngl over
headless EGL, using an orthographic camera at the default field-camera pitch
(48.68° below horizontal), one pixel-centred sample and nearest texture lookup.
Ground texture scroll and VRAM texture animation are frozen at frame 27, an
aesthetic fit to Bulbagarden's Cherrygrove screenshot, not a game constant.

Output: a 24064×6656 image as 256×256 XYZ tiles in `public/overworld/` (native
zoom 7 lossless WebP; levels 0–6 BOX-downsampled lossy WebP), the image size
and region outlines the map reads in `src/overworld/regions.json`, and
`public/overworld/manifest.json` with ROM hashes, tool and GL driver versions,
camera, frame choice, substitutions, exclusions and one SHA-256 over the
`sha256sum` lines of every published file. Pixels depend on GPU and driver; one machine rebuilds byte-identically. Region cells, with
their matrix position, map member and `groundY`, stay in the build's
`tools/overworld-map/build/regions.json`; the hashed ROMs regenerate them.

# Regions

A region is a non-placeholder matrix-0 zone of map type town or road; every
excluded zone is reported with its reason. A cell's zone id is the u16 at byte
8 + 2(z × width + x) of the matrix member. Boundaries are traced in matrix
coordinates, so internal edges cancel whatever the ground height. Each shared
corner takes the mean `groundY` of its eligible cells and is projected once,
giving one outer ring per connected area, holes and separate parts kept, and
borders that neighbours draw along the same projected points. A ring keeps
only the corners where its projected outline turns, so a shared border may be
split at different corners on each side. The corner mean is a presentation
convention, recorded as the manifest's `regionCornerMethod`; cell membership
and heights are unchanged.

# Browser

`buildRegionTargets` joins regions to the served location index by producer
area id, labelling them from page/section names or ROM names. A region with a
target selects the same key as the Area selector, so the encounter panel stays
authoritative. Each area is one compound Leaflet polygon with even-odd fill and
simplification off, so shared borders never diverge. Leaflet loads only
viewport tiles, clamps to native zoom 7 and renders pixelated up to zoom 9.

The window is a grid: header row, then map plus an encounter column at 70 rem
and wider, or map above a row capped at 45dvh (map at least 12 rem) when
narrower. Nothing overlays the map, so framing a selection only re-measures the
container and fits the rings with a 24 px margin. App owns one
`EncounterTimeView`, absent from request keys and map props. VT323 (SIL OFL) is
the only display font.

Design basis: the map is Tidwell's Center Stage with a Collapsible Panel and a
Two-Panel Selector; Dynamic Queries justify single-period radios plus an All
metavalue; Krug and Norman justify conventional controls, visible current state
and omitting needless words. These are heuristics, not measured usability
gains. Day-first favours time-specific lookup; if users mostly compare periods,
All times would be the better default. Borderless resting regions trade
discoverability for an uncluttered map; selector, datatips and selection remain.

# Testability

Extraction and geometry unit tests use fixtures instead of ROMs. The manifest
exposes inputs, exclusions and the file digest, and
`scripts/check-overworld-assets.ts` verifies committed bytes. Browser behavior
is checked against the served location index without rebuilding assets.
