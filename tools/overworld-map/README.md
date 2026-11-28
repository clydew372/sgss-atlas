# Overworld map builder

This offline pipeline regenerates the committed overworld tiles and region
outlines from your own Sacred Gold and Storm Silver ROMs. It has an
extractor, a scene assembler, an OpenGL renderer and unit tests. Atlas's
server never runs it.

| Module | Role |
| --- | --- |
| `build.py` | Command-line entry point. It converts models with apicula, runs every stage, cuts the WebP tile pyramid and writes the manifest. |
| `extract.py` | Reads the ROM archives and zone tables, and checks that both ROMs agree. |
| `floor.py` | Decodes tile attributes and BDHC floor plates into the positions where the player can stand. |
| `scene_geometry.py` | Places map and building models, crops the layout, and traces region outlines. |
| `view_mask.py` | Bounds, per pixel block, the depth a pixel needs for the field camera to show it from some standing position. |
| `render_gl.py` | Renders orthographic chunks with moderngl over headless EGL and blanks pixels the camera never shows. |
| `vulture_allowlist.py` | Names attributes that only moderngl reads, so vulture doesn't report them as dead code. |

* [Map and sprite assets](../../docs/assets.md#rebuild-the-overworld-map)
  gives the build command and warns about the directories it overwrites.
* [Overworld map](../../docs/overworld-map.md) explains the design.

`bun run check:map` runs the formatter, the linters and the unit tests, which
use small fixtures instead of ROMs.
