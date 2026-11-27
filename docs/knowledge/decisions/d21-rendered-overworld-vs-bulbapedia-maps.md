---
type: Workflow Decision
title: Rendered overworld map vs Bulbapedia map images
description: The overworld map base is rendered offline from the game's own map models at the default field-camera pitch, not stitched from Bulbagarden Archives location images or DSPRE editor screenshots.
tags: [product, map, assets, decision]
status: draft
generated: { by: oh-my-pi/openai-codex-gpt-6.1-sol, at: 2026-10-12T00:00:00Z }
sources:
  - id: user-request
    resource: "scope: overworld map request in the 2026-10-07 Atlas development session; no durable source artifact"
    title: Interactive overworld map, overworld regions only, choose Bulbapedia images or custom renders
    author: human:clydew372
  - id: field-camera
    resource: "scope: HGSS decompilation on the authoring workstation; /mnt/data12/projects/pokemon-source/hgss/pokemon_gs_VER20090723_2/src/field/field_camera.dat preset 0"
    title: Default field camera (angle X -0x229e, perspective)
  - id: archive-parity
    resource: "scope: byte comparison of retail and hack NitroFS archives in the 2026-10-07 research spike; no durable source artifact"
    title: HeartGold/SoulSilver vs Sacred Gold/Storm Silver map archive comparison
  - id: archives-maps
    resource: https://archives.bulbagarden.net/wiki/File:Johto_Route_29_HGSS.png
    title: Bulbagarden Archives HGSS location map images (sampled)
---

## Winner

The offline render wins: Atlas renders its overworld base map from the game's
matrix-0 map models, placed exterior buildings, and their texture packs, with an
orthographic camera pitched at the default field camera's angle (`-0x229e` DS
angle units, 48.68° below horizontal). The output is a raster tile pyramid plus
region geometry projected from the same matrix cells, so every region outline
names the zone id and matrix cell it came from.

Evidence from the 2026-10-07 spikes:

| Criterion | Bulbagarden Archives images | Offline render |
| --- | --- | --- |
| SGSS fidelity | Faithful: matrix, land, area, building, and texture archives are byte-identical between each retail game and its hack | Same archives; equally faithful |
| Registration | Arbitrary crops; four adjacent Johto images overran or fell short of their matrix cells by 19–522 px and overlapped each other | Exact by construction: one scene, one camera, 512 world units per cell |
| Baked-in sprites | Player or NPC sprites in the sampled Cherrygrove, New Bark, Route 1, and Route 46 images | None: event objects are not part of map models |
| Coverage | No Kanto Route 23 image | Every non-empty matrix cell |
| Region geometry | Hand-traced over an unregistered composite | Projected from matrix zone cells |
| Licence | Fair-use claims, not a licence | Game-derived as well; no licence either |

## How the loser's purpose survives

* **Bulbapedia images** offered low effort and a familiar look. The render uses
  the camera angle those images were captured at; New Bark Town rendered this
  way matches its Archives image in layout, angle, and scale.
* **DSPRE** was the suggested renderer. It is a Windows Forms application whose
  map view renders one map at a time with an editor camera and exports 512×512
  screenshots; it has no game-camera or batch mode. Its source remains the
  layout reference for land data, building records, and area-data texture
  packs; rendering uses apicula (NSBMD/NSBTX to glTF) and, since
  [d22](d22-purpose-built-gl-renderer-vs-blender-eevee.md), a purpose-built
  OpenGL renderer in place of headless Blender.
* **The perspective game camera** cannot be reproduced cell by cell:
  independently framed perspective views do not tile without seams. An
  orthographic camera at the same pitch keeps the in-game viewing angle and
  stays seamless.

## Enforced where

Atlas reads ROM images only in the offline builder under
`tools/overworld-map/`; runtime, import, and gate paths do
not touch ROMs, and the builder extracts no dataset facts. Atlas serves rendered
map rasters, not raw ROM models, textures, or sprites. This narrowed the system
concept's former "no extracted ROM artwork" boundary and required human approval
at that time; it is not a current approval assertion.

The [builder entry point](../../../tools/overworld-map/README.md) routes to the
[asset runbook](../workflow/overworld-map-assets.md) for commands. The manifest
records ROM SHA-1s, tool versions, and per-file SHA-256; the asset checker
verifies committed files. Current rendering and encoding details belong to
[architecture](../architecture/overworld-map.md) and [d22](d22-purpose-built-gl-renderer-vs-blender-eevee.md).
