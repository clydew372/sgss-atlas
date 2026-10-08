---
type: Workflow Decision
title: Purpose-built GL renderer vs Blender EEVEE
description: The overworld composite is rasterized by a purpose-built OpenGL 3.3 pass that reproduces EEVEE's sampling, film filter, and save dither, replacing headless Blender; a full rebuild drops from 551.6 s to 13 s.
tags: [architecture, map, assets, performance, decision]
status: draft
generated: { by: oh-my-pi/anthropic-claude, at: 2026-10-08T00:00:00Z }
sources:
  - id: user-request
    resource: "scope: 2026-10-08 Atlas session request for a full overworld rebuild under 60 s, permitting a full rewrite of the rendering pipeline; no durable source artifact"
    title: Overworld rebuild under one minute
    author: human:clydew372
  - id: blender-source
    resource: https://projects.blender.org/blender/blender/src/tag/v5.0.1
    title: Blender v5.0.1 source (EEVEE film, sampling, pipeline; imbuf conversion)
  - id: pikus
    resource: "scope: authoring-workstation book library; outside this repository at /mnt/data12/library/notes/writing-efficient-programs/SUMMARY.md"
    title: The Art of Writing Efficient Programs (Pikus), chapter notes 1-12
  - id: muratori
    resource: "scope: authoring-workstation notes; outside this repository at /mnt/data12/library/notes/simple-code-high-performance.md"
    title: Simple Code, High Performance (Muratori lecture notes)
  - id: feathers
    resource: "scope: authoring-workstation notes; outside this repository at /mnt/data12/library/notes/working-with-legacy-code/"
    title: Working Effectively with Legacy Code (Feathers), chapter notes
---

## Context

The decision in [d21](d21-rendered-overworld-vs-bulbapedia-maps.md) was to render
the map offline. That renderer was headless Blender 5.0.1 with EEVEE, and a full
rebuild took 551.6 s, 466 s of it inside Blender. A profile of the 466 s:

* **Imports, 131.7 s.** Each glTF import's operator calls refresh the whole
  view layer, so per-import cost grew from 0.03 s to 0.26 s as the scene filled
  (`bpy/ops.py` `_view_layer_update`, 104 s across 2,476 calls).
* **Chunk rendering, about 283 s.** Measured chunks took 6 to 48 s each for
  identical pixels, while the GPU ran at 25–60% load. The cost was CPU-side and
  state-dependent.

The work the machine actually has to do is small. It must rasterize 361,126
triangles from 1,354 placed models, with 5.3 M texels of unlit textures, into
159 M output pixels with 64 samples. A GPU does that in seconds.

## Options

| Option | Rebuild | Output | Cost |
| --- | --- | --- | --- |
| Tune Blender (scratch-scene import, parallel Blender processes) | Prototype: import 132 s → 24 s; render time unpredictable | Byte-identical (prototype verified on 4 chunks) | Blender stays a 466 s-class dependency with unexplained render variance; well short of 60 s |
| Lower EEVEE samples or larger chunks | Proportionally faster | Changes most pixels (16 samples: 41% of pixels move, up to 19 levels) | Visual sign-off for a worse image |
| **Purpose-built OpenGL renderer reproducing EEVEE (chosen)** | 13 s end to end | 99.25% of pixels identical to EEVEE, 99.91% within one level; `regions.json` byte-identical | New code that must track what EEVEE did; depends on a GPU, as before |

## Winner

`tools/overworld-map/scene_geometry.py` loads apicula's glTF directly. It
computes the image extent, `yOffset`, per-cell `groundY`, and outlines with
Blender's float32 rules, and it reproduces the previous `regions.json`
byte for byte.

`tools/overworld-map/render_gl.py` renders 2048 px chunks with moderngl over
headless EGL. It reproduces EEVEE wherever the bytes depend on it: Halton
(2, 3) jitter, the 1.5 px Gaussian film gather with half-float storage
rounding, depth-tested alpha clip, sorted dual-source blending, Blender's byte
vertex colours, the Standard view, and the triangular save dither. Each item
cites its Blender source file in the module docstring. EEVEE's luma weighting
is left out because the reference matches only without it: 99.8% against 66.5%
exact pixels on a dense chunk.

Tile encoding runs in 12 forked workers, which share the in-memory composite.
WebP encoding stops scaling past the 6 performance cores.

## How the loser's purpose survives

* **Blender EEVEE** set the look and served as the oracle. The new renderer
  ports each EEVEE stage that decides the output bytes. The last EEVEE
  composite is the characterization reference for every change: 99.25% of
  pixels exact, and every larger difference is attributed above.
* **Lower sample counts and larger chunks** aimed at speed. The GPU pass
  already reaches that speed at 64 samples and the original 2048 px chunks,
  so the image does not change.

## Consequences

* The output keeps EEVEE's look but not three EEVEE defects:
  * **Coplanar alpha-clip seams (85% of the >16-level differences).** These are
    the "thin dark gaps" the architecture recorded as unexplained.
  * **Misplaced skinned-building parts.** The old script did not re-target the
    armature modifier when it copied a skinned building.
  * **108 importer bone-shape spheres.** The glTF importer creates these and
    the old script rendered them.
* Pixels are GPU- and driver-dependent, as EEVEE's were. The manifest records
  the renderer, GL renderer string, and driver version, and rebuilds on one
  machine are byte-identical.
* Blender is no longer a prerequisite. moderngl joins the pinned Python
  dependencies.
* The builder's Python is now gated by ruff, basedpyright, vulture, and a unit
  suite in `scripts/verify.sh`.

## Enforced where

The performance budget's overworld row records the 60 s threshold and its
measurement. The builder prints a per-stage receipt.
`bun run scripts/check-overworld-assets.ts` verifies committed assets against
the manifest. The architecture's testability section names the unit
obligations.
