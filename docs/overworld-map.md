# Overworld map

The map is read-only presentation. It owns no names and no encounter facts; it
only lets the user pick a place. The rules it must satisfy are in
[R-03](requirements.md#r-03-overworld-map-and-time-view), and the commands that
rebuild it are in [Map and sprite assets](assets.md).

## Offline builder

`tools/overworld-map/` is the only code in Atlas that reads ROMs. The server
and the importer never open one. The builder runs in three stages.

1. **Extract.** `extract.py` reads both ROMs and stops unless their map and
   field archives and ARM9 zone tables are byte-identical, so one render
   serves both hacks.
2. **Assemble.** `scene_geometry.py` loads the matrix-0 maps and placed
   buildings as glTF, converted by apicula. When a building model is missing,
   it substitutes the game's fallback model. The wind billboard is left out.
3. **Render.** `render_gl.py` rasterizes 2048 px chunks with moderngl over
   headless EGL. It uses an orthographic camera at the game's default
   field-camera pitch, 48.68° below horizontal, with one pixel-centered sample
   and nearest-texel lookup. Ground texture scrolling and texture animation
   are frozen at frame 27. That frame was chosen by eye to match
   Bulbagarden's Cherrygrove City screenshot; it isn't a game constant.

The output is a 24064 × 6656 image cut into 256 × 256 XYZ tiles:

* `public/overworld/` holds the tiles. Native zoom 7 is lossless WebP, and
  zoom levels 0 to 6 are box-downsampled lossy WebP.
* `src/overworld/regions.json` holds the image size and the region outlines
  the browser reads.
* `public/overworld/manifest.json` records the ROM hashes, tool and GL driver
  versions, camera, frame choice, substitutions and exclusions. It also holds
  one SHA-256 over the `sha256sum` lines of every published file.

Pixels depend on the GPU and driver; one machine rebuilds byte-identically.
Region cells, with their matrix position, map member and `groundY`, stay in
the ignored `tools/overworld-map/build/regions.json`. The hashed ROMs
regenerate them.

## Regions

A region is a non-placeholder matrix-0 zone whose map type is town or road.
The builder reports every excluded zone with its reason. A cell's zone id is
the little-endian u16 at byte offset 8 + 2 × (z × width + x) of the matrix
member.

Boundaries are traced in matrix coordinates, so internal edges cancel
whatever the ground height. Each shared corner takes the mean `groundY` of its
eligible cells and is projected once. That gives one outer ring per connected
area, keeps holes and separate parts, and makes neighbors draw their shared
border through the same projected points. A ring keeps only the corners where
its projected outline turns, so a shared border may be split at different
corners on each side. The corner mean is a display convention, recorded as
the manifest's `regionCornerMethod`; cell membership and heights are
unchanged.

## Browser

`buildRegionTargets` in `src/locationPages.ts` joins regions to the served
location index by producer area id. It labels them from page and section
names, or from ROM names for raw zones. A region with a target selects the
same key as the **Area** menu, so the encounter panel stays the single source
of truth. `src/overworld/OverworldMap.tsx` draws each area as one compound
Leaflet polygon with even-odd fill and simplification off, so shared borders
never diverge. Leaflet loads only the tiles in view, stops at native zoom 7
and scales pixelated up to zoom 9.

The window is a CSS grid: the header row, then the map with an encounter
column at 70 rem and wider, or the map above a row capped at 45dvh when
narrower. The map keeps at least 12 rem. Nothing overlays the map, so framing a
selection only re-measures the container and fits the outlines with a 24 px
margin. `App` owns the time view (`EncounterTimeView`), which appears in no
request key and no map prop, so changing it can't refetch or redraw the map.

## Design basis

* The map follows the Center Stage pattern, with a Collapsible Panel and a
  Two-Panel Selector (Tidwell, *Designing Interfaces*).
* The Dynamic Queries pattern justifies single-period choices plus an All
  times option.
* Krug (*Don't Make Me Think*) and Norman (*The Design of Everyday Things*)
  justify conventional controls, visible current state and leaving out
  needless words.
* The dotted selection outline comes from the pkmnmap4 map viewer.

These are heuristics, not measured usability gains. Starting at Day favors
looking up one time; if users mostly compare periods, All times would be the
better default. Regions have no resting outline, which trades discoverability
for an uncluttered map; the menu, datatips and the selection outline remain.

## Tests

Extraction and geometry unit tests in `tools/overworld-map/tests/` use small
fixtures instead of ROMs. `bun run check:assets` verifies committed bytes
against the manifest. Browser behavior is checked against the served location
index without rebuilding assets.
