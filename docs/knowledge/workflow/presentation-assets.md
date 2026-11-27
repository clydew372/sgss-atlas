---
type: Runbook
title: Presentation Asset Maintenance
description: Rebuild and validate the overworld tiles and region geometry from local ROMs, and verify or reacquire the Pokémon menu sprites.
status: draft
generated: { by: oh-my-pi/anthropic-claude-opus-5-5, at: 2026-11-27T00:00:00Z }
sources:
  - { id: builder, resource: ../../../tools/overworld-map/build.py }
  - { id: map-checker, resource: ../../../scripts/check-overworld-assets.ts }
  - { id: sprites, resource: ../../../scripts/download-bulbapedia-sprites.ts }
  - { id: sprite-manifest, resource: ../../../public/pokemon-sprites/bulbagarden/manifest.json }
---

These assets are presentation only: neither the map nor the sprites supply
encounter facts. How they are used is in [Overworld Map](../architecture/overworld-map.md)
and [Location Table Formatting](../architecture/location-table-formatting.md).

# Overworld map

Needs `uv`, apicula at commit `3d4e91e14045392a49c89e86dab8cb936225588c`,
OpenGL 3.3 through headless EGL, and legal Sacred Gold and Storm Silver ROMs.

```sh
uv run --project tools/overworld-map --locked python tools/overworld-map/build.py \
  --sacred-gold "/mnt/data12/games/roms/Pokemon - Sacred Gold.nds" \
  --storm-silver "/mnt/data12/games/roms/Pokemon - Storm Silver.nds" \
  --apicula "$HOME/.cargo/bin/apicula"
```

**Destructive:** the build deletes and recreates `tools/overworld-map/build/`
and `public/overworld/` and rewrites `src/overworld/regions.json`; check that
nothing else lives there, and never point `--work`, `--output` or `--regions`
elsewhere. Review images go to `/tmp/sgss-map-research/OverworldRender/`. A
failed ROM parity or format check stops the build; never bypass it by editing
intermediates. ROMs and intermediates stay in the ignored `build/`; commit
`public/overworld/` and `src/overworld/regions.json` together.

Then run `bun run scripts/check-overworld-assets.ts`. It recomputes the
manifest's digest over every published file, including the regions file, so any
changed, missing or unlisted file fails; `git diff` against the commit that last
changed the manifest names it. It does not rebuild, verify ROM facts or test the
browser.

# Pokémon sprites

`bun run scripts/download-bulbapedia-sprites.ts --check` verifies offline that
`public/pokemon-sprites/bulbagarden/` holds exactly 493 base-form 32×32 PNGs
matching the manifest's sizes and SHA-1s. Without `--check` the script
downloads them again from Bulbagarden Archives, verifies them against Archives
metadata and rewrites the manifest: each sprite's Archives URL, timestamp, size
and SHA-1, under the time the run finished.
