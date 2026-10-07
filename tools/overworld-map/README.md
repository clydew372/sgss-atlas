# SGSS overworld map builder

This offline pipeline extracts the matrix-0 overworld from both Sacred Gold and Storm Silver, verifies the identical map archives and zone table, converts Nitro models with apicula, renders one shared orthographic scene in Blender, and writes the tile pyramid and region geometry consumed by Atlas. Runtime code and the dataset importer never open a ROM.

## Prerequisites

- `uv` for the pinned Python environment (`pyproject.toml` and `uv.lock`), which pins ndspy, Pillow, and NumPy (needed by Blender's bundled glTF importer).
- `apicula` at commit `3d4e91e14045392a49c89e86dab8cb936225588c` (the source is https://github.com/scurest/apicula).
- Blender 5.0.1 (the renderer appends this tool's uv environment and Blender's Python dynamic-library path for the glTF importer).
- The two read-only ROMs at `/mnt/data12/games/roms/` (or equivalent local paths). Neither ROM nor extracted model/texture data is committed.

## Rebuild

From the repository root, run this single command (edit the two ROM paths if necessary):

```sh
uv run --project tools/overworld-map --locked python tools/overworld-map/build.py --sacred-gold "/mnt/data12/games/roms/Pokemon - Sacred Gold.nds" --storm-silver "/mnt/data12/games/roms/Pokemon - Storm Silver.nds" --apicula "$HOME/.cargo/bin/apicula" --blender /usr/bin/blender
```

The command removes/recreates only `tools/overworld-map/build/` and generated `public/overworld/` outputs. It verifies byte equality for `a/0/4/1`, `a/0/6/5`, `a/0/4/2`, `a/0/4/3`, `a/0/4/4`, `a/0/4/0`, `a/0/7/0`, plus the decompressed ARM9 zone-table bytes. The shape-based locator requires one 540-record, 24-byte table whose wild-table id is `0xff` or below 142, area-data id is below 106, and matrix id is below the actual `a/0/4/1` member count. Map type is the flags word at record `+0x14`, bits 8–11; this agrees with `../sgss-data/crates/extract/src/areas.rs` (`MAPTYPE_SHIFT=8`, `MAPTYPE_MASK=0xF`) and DSPRE's `ROMFiles/MapHeader.cs` `HeaderHGSS` field order.

`src/field/worldmap.c` stores the matrix height byte; `src/field/div_map.c` applies it as `height_base * HARF_GRID_SIZE * FX32_ONE`, with `HARF_GRID_SIZE = ONE_GRID_SIZE / 2` and `ONE_GRID_SIZE = 16` in `worldmap_def.h`, hence 8 world units per height level. The matrix parser requires both zone/height flags to equal 1 and exact length `8 + 5 * width * height`; matrix cells with map member `0xffff` are empty, and are skipped.

## Outputs and provenance

- `public/overworld/tiles/{z}/{x}/{y}.webp`: WebP quality 95 (method 6), 256×256, XYZ addressing, levels 0 through 7; the source composite is padded at its right and bottom to keep every zoom level geometrically registered.
Quality 95 (method 6) is retained from the prior complete-pyramid quality study. This corrected rebuild contains 52,684,788 tile bytes; the earlier lossless-size and PSNR measurements predate terrain-height projection, resource-list substitutions, and right/bottom padding, so they are not a direct comparison for these outputs.

- `src/overworld/regions.json`: image dimensions, camera and formula/y-offset, ROM SHA-1s, matrix and zone-table origins, sorted eligible town/road cells (including map member provenance, integer pixel-pair polygons, and per-cell `groundY`), and projected polygons.
- `public/overworld/manifest.json`: generator versions, ROM hashes, parity statement, SHA-256/byte count for every committed tile, building model substitutions, every excluded-zone reason, and a `regions` entry hashing `src/overworld/regions.json`.

Only zones whose zone-table matrix id is 0 and map type is TOWN or ROAD receive a region polygon. The extractor reports every matrix-0 zone excluded by eligibility and every zone-table matrix-0 zone with no cells in matrix 0. Region-cell groundY is the area-weighted mode of map-model world Z (game Y), quantized to 0.01 world units, over faces whose transformed world normal has z > 0.9; horizontal water surfaces count as ground. Each projected cell rectangle uses that groundY. Only edge-sharing cells with equal groundY merge, so height steps keep separate rings. Camera pitch is computed from ROM overlay 1 offset `0x20B78`, angle `-0x229e` DS units (48.6804° below horizontal). The composite is padded on its right/bottom to a multiple of `2^maxZoom` before tiling; `image.width` and `image.height` include this padding.

Land-data building positions are signed s32 fixed-point world units divided by 4096, and the renderer adds them to the map-cell center without applying matrix height. The rotation is a 3-axis VecFx32 (three s32 fields); because `map3d_object.c` sets `RotateFlg` false for land-data objects, extraction fails if any rotation component is non-zero. The `model_set` u16 at offset 0 of the area's `a/0/4/2` resource parameter selects an `a/0/4/3` build-model list of u16 count followed by that many u16 model ids (`mapresource.c`: `ResourceParam.model_set`, `ModelFile[0]`, `ModelFile[i+1]`). Models absent from the list are rendered as model 0, matching `map3d_object.c` resource substitution. Every substitution is listed in the manifest.

The renderer fails if any imported geometry lies left of x=0. The rendered composite is projected with the exact camera pitch. The result is rendered offline from game map models and placed buildings; no interior, cave, item, trainer, or sprite markers are introduced.

Building model 28 (`wind`) remains excluded: its glTF geometry is a translucent horizontal wind-effect billboard, not static town geometry, and is listed under `renderExclusions` in the manifest.


Temporary ROM-derived binary inputs, glTF conversions, chunk renders, and the full-size composite exist only under the ignored build directory. Commit the rendered tile products, not those raw/intermediate assets. After rebuilding, `bun run scripts/check-overworld-assets.ts` checks all committed files against the manifest and rejects missing, extra, or mismatched files.
