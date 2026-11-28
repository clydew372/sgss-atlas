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
   serves both hacks. It also stops unless every matrix-0 zone uses field
   camera preset 0, and `floor.py` lists where the player can stand (see
   [View mask](#view-mask)).
2. **Assemble.** `scene_geometry.py` loads the matrix-0 maps and placed
   buildings as glTF, converted by apicula. When a building model is missing,
   it substitutes the game's fallback model. The wind billboard is left out.
3. **Render.** `render_gl.py` rasterizes 2048 px chunks with moderngl over
   headless EGL. It uses an orthographic camera at the game's default
   field-camera pitch, 48.68° below horizontal, with one pixel-centered sample
   and nearest-texel lookup. Ground texture scrolling and texture animation
   are frozen at frame 27. That frame was chosen by eye to match
   Bulbagarden's Cherrygrove City screenshot; it isn't a game constant.
   Pixels the game's camera can never show become background, and the image
   is cropped to the rest.

The output is a 22528 × 6016 image cut into 256 × 256 XYZ tiles:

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

## View mask

The render shows the whole matrix, including map edges and backfaces no
player ever sees. The game's field camera follows the player at a fixed
distance with a 4:3 perspective view (field camera preset 0 at ROM overlay 1
+0x20B78: distance 0x29AEC1, half vertical angle 0x5C1, near 150, far 1200).
Its axis is the render's view axis, so from the player at image point
(xT, yT) and depth dT, a pixel at (x, y) whose opaque surface has depth d is
shown when |x − xT| and |y − yT| are within w × 126.42 / 666.92 and
w × 94.82 / 666.92, and w = d − dT + 666.92 is at least 150. In the player's
plane that is 253 × 190 world units, about one per screen pixel.

The player can stand at the centre of every tile whose attribute bit 15 is
clear, at the height of each BDHC floor plate under that centre, as the
field code reads them (`GetHitAttr`, `GetHeightForBlock`). On a tile with no
plate the height lookup fails and the player keeps their height, which the
step check only allows within 20 of 0, so a plate-less region takes the
heights of plated neighbours in that range. Of the 98119 standing positions,
none lie in filler cells; 27 plate-less tiles have no such neighbour and are
left out.

`view_mask.py` merges the positions into runs along each image row and keeps,
for every 8 × 8 pixel block, the least depth any position needs there. The
renderer reads back its depth buffer and keeps a pixel when its depth reaches
its block's threshold. Every simplification keeps more than the camera shows,
never less: whole blocks, every plate height a tile has, any far-plane
clipping and any occlusion are all treated as visible. Occlusion matters at
cliffs, where a far, lower surface can pass while a nearer, higher one
beside it doesn't. The camera model, the target runs and the crop box are in
the manifest's `camera.viewMask`; the crop shifts `xOffset` and `yOffset`.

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

Extraction, floor, view-mask and geometry unit tests in
`tools/overworld-map/tests/` use small fixtures instead of ROMs. The view-mask
thresholds are checked against a per-pixel evaluation of the frustum
inequalities. `bun run check:assets` verifies committed bytes
against the manifest. Browser behavior is checked against the served location
index without rebuilding assets.
