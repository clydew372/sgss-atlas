---
type: Requirement
title: R-03 Overworld Map
description: A pan-and-zoom Johto and Kanto overworld map whose outdoor regions select the existing location view; interiors, caves, items, and trainers are not linked or marked.
tags: [requirement, map, ui, accessibility]
status: draft
generated: { by: oh-my-pi/anthropic-claude, at: 2026-10-07T00:00:00Z }
sources:
  - id: user-request
    resource: "scope: overworld map request in the 2026-10-07 Atlas development session; no durable source artifact"
    title: Interactive overworld map, overworld regions only, no item or trainer sprites
    author: human:clydew372
  - id: map-source
    resource: ../decisions/d21-rendered-overworld-vs-bulbapedia-maps.md
    title: Rendered overworld map vs Bulbapedia map images
---

# Requirement

The browser MUST show one pan-and-zoom overworld map of Johto and Kanto rendered
per [d21](../decisions/d21-rendered-overworld-vs-bulbapedia-maps.md). Only areas
whose zone sits on the overworld matrix (matrix 0) with a town or road map type
are regions; interiors, caves, gates, and separate-matrix areas are not. The map
adds no item, trainer, NPC, or entrance markers. Activating a region selects the
same location the Area selector would select for that area, so the existing
encounter tables answer it; selecting from the Area selector shows the matching
regions. Region identity is the producer's `AreaId`; labels come from the served
location index, never from the map artifact.

# Oracle

The generated region list is checked against the ROM it was built from: each
region's cells carry their matrix zone offset, and every matrix-0 zone that is
not a region is reported with its exclusion reason by the builder. Committed
assets are checked against their manifest. User-visible behaviour is observed
in the running browser against the served location index.

# Acceptance

| ID | Observable obligation | Evidence |
| --- | --- | --- |
| AC-1 | Regions are exactly the matrix-0 town/road zones; every excluded matrix-0 zone is listed with its reason. | Builder report and `src/overworld/regions.json` provenance. |
| AC-2 | The base map has no seams, chunk boundaries, or baked-in event sprites, and committed tiles match the manifest. | Overview render inspection; `bun run scripts/check-overworld-assets.ts`. |
| AC-3 | Activating a region with published encounters selects its eligible page or raw-zone choice; the Area selector and encounter tables follow. A region without published encounters states so and leaves the selection unchanged. | Running browser; `src/overworld` region-target tests. |
| AC-4 | Choosing an area in the selector marks its regions as selected and brings them into view. | Running browser. |
| AC-5 | Regions are keyboard-operable with visible focus, carry accessible names and pressed state, and distinguish encounter-bearing from encounter-less regions by outline style and text, not colour alone; a skip link bypasses the map. | Running browser keyboard pass. |
| AC-6 | The map pans, zooms, resets to the whole map, and remains usable at 320 px width and on touch without hover. | Running browser at 320 px and desktop widths. |
