# Map and sprite assets

The overworld tiles and the Pokémon menu sprites are committed, so a normal
build never regenerates them. They're presentation only: neither supplies an
encounter fact. To verify both sets against their manifests, run:

```sh
bun run check:assets
```

## Rebuild the overworld map

You need the following:

* `uv`;
* [apicula](https://github.com/scurest/apicula) at commit
  `3d4e91e14045392a49c89e86dab8cb936225588c`;
* OpenGL 3.3 through headless EGL, which in practice means Linux with a GPU
  driver; and
* legally obtained Sacred Gold and Storm Silver ROMs.

> **Warning:** The build deletes and recreates `tools/overworld-map/build/`
> and `public/overworld/`, and rewrites `src/overworld/regions.json`. Check
> that nothing else lives there, and never point `--work`, `--output` or
> `--regions` anywhere else.

```sh
uv run --project tools/overworld-map --locked python tools/overworld-map/build.py \
  --sacred-gold "/path/to/Pokemon - Sacred Gold.nds" \
  --storm-silver "/path/to/Pokemon - Storm Silver.nds" \
  --apicula "$HOME/.cargo/bin/apicula"
```

Review images go to `/tmp/sgss-map-research/OverworldRender/`. A failed ROM
parity or format check stops the build. Never get past one by editing
intermediate files. ROMs and intermediates stay in the ignored `build/`
directory.

After the build:

1. Run `bun run check:assets`. It recomputes the manifest's digest over every
   published file, `regions.json` included, so a changed, missing or unlisted
   file fails. `git diff` against the commit that last changed the manifest
   shows which one.
2. Inspect the map in the running app; the checker doesn't rebuild, verify ROM
   facts or test the browser.
3. Commit `public/overworld/` and `src/overworld/regions.json` together.

[Overworld map](overworld-map.md) explains what the builder does and why.

## Verify or download the sprites

```sh
bun run scripts/download-bulbapedia-sprites.ts --check
```

With `--check`, the script works offline. It verifies that
`public/pokemon-sprites/bulbagarden/` holds exactly 493 base-form 32 × 32 PNG
files whose sizes and SHA-1 hashes match the manifest.

Without `--check`, it downloads the sprites again from Bulbagarden Archives,
verifies them against Archives metadata and rewrites the manifest. For each
sprite, the manifest records the Archives URL, timestamp, size and SHA-1,
under the time the run finished. Run it only when the sprite set should
change, and commit the sprites and the manifest together.
