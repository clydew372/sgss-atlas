---
type: Runbook
title: Overworld Map Asset Maintenance
description: Rebuild and validate committed overworld tiles and region geometry from local Sacred Gold and Storm Silver ROMs.
tags: [runbook, map, assets]
status: draft
generated: { by: oh-my-pi/openai-codex-gpt-6.1-sol, at: 2026-10-12T00:00:00Z }
sources:
  - id: builder
    resource: ../../../tools/overworld-map/build.py
    title: Overworld build command and output lifecycle
  - id: extractor
    resource: ../../../tools/overworld-map/extract.py
    title: ROM extraction and input checks
  - id: asset-checker
    resource: ../../../scripts/check-overworld-assets.ts
    title: Committed map asset manifest checker
  - id: tool-readme
    resource: ../../../tools/overworld-map/README.md
    title: Builder entry point
---

The builder's native [tool entry point](../../../tools/overworld-map/README.md)
routes here for commands and to the architecture for implementation contracts.
This runbook is the sole command authority.

# Scope

Use this runbook only when intentionally regenerating map assets. The Atlas
browser and importer do not read ROMs. The builder is offline and writes the
shared map outputs consumed by the browser. For rendering, projection, parity,
and provenance contracts, see the [Overworld Map architecture](../architecture/overworld-map.md).

# Prerequisites

- `uv` and the locked Python project in `tools/overworld-map/` (ndspy, Pillow,
  NumPy, and moderngl; development checks additionally use ruff, basedpyright,
  and vulture).
- `apicula` at commit `3d4e91e14045392a49c89e86dab8cb936225588c`.
- OpenGL 3.3 via headless EGL and a working GPU driver.
- Read-only Sacred Gold and Storm Silver `.nds` ROMs. The paths below are the
  reference workstation paths; supply your local legal copies if different.

# Rebuild

From the repository root, passing both ROM paths and the apicula executable:

```sh
uv run --project tools/overworld-map --locked python tools/overworld-map/build.py --sacred-gold "/mnt/data12/games/roms/Pokemon - Sacred Gold.nds" --storm-silver "/mnt/data12/games/roms/Pokemon - Storm Silver.nds" --apicula "$HOME/.cargo/bin/apicula"
```

Native zoom tiles are lossless WebP; reduced pyramid levels are lossy. See the
[raster contract](../architecture/overworld-map.md#crisp-raster-and-zoom-levels)
for exact encoding and sampling details.

The command removes and recreates `tools/overworld-map/build/` and
`public/overworld/`, and rewrites `src/overworld/regions.json`. Do not point
`--work`, `--output`, or `--regions` at unrelated paths. Because this command
deletes and recreates generated directories, an agent MUST obtain human
approval before running it, as required by
[AGENTS.md](../../../AGENTS.md#human-gates); preserving local data does not
replace that approval. Build outputs include the XYZ WebP tiles, region JSON,
and `public/overworld/manifest.json`. The builder also writes temporary visual
review images under `/tmp/sgss-map-research/OverworldRender/`; these are not
committed map assets.

Extraction checks cross-hack byte equality of the required map/field archives
and ARM9 zone table before rendering. A failed parity, format, or unsupported
rendering check stops the build; do not bypass it by editing intermediate data.

# Validate committed outputs

After a successful rebuild, from the repository root run:

```sh
bun run scripts/check-overworld-assets.ts
```

This checker reads `public/overworld/manifest.json`, verifies listed file paths,
byte counts and SHA-256 hashes, rejects unlisted files, and checks the hash and
byte count of the referenced regions artifact (`src/overworld/regions.json`). It
does not rebuild the map, validate ROM-derived facts independently, or inspect
browser behavior. The manifest records generator/runtime and ROM provenance,
archive parity, exclusions and substitutions; the regions artifact records the
ROM source hashes and zone-byte provenance. Keep these artifacts together.

# Source boundary

ROMs and extracted binaries/glTF intermediates stay local under the ignored
`tools/overworld-map/build/`; do not commit them. Commit generated
`public/overworld/` products, `public/overworld/manifest.json`, and
`src/overworld/regions.json` together. The generator's image assets originate
from the hack ROM map models and placed buildings, not from Bulbapedia map
images. See [d21](../decisions/d21-rendered-overworld-vs-bulbapedia-maps.md)
for that decision and the architecture concept for eligibility, rendering, and
browser-selection behavior.
