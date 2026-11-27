---
type: Runbook
title: Location Table Presentation Asset Maintenance
description: Regenerate or verify the locally served Pokémon menu sprites without changing encounter facts.
tags: [runbook, locations, presentation, provenance]
status: draft
generated: { by: oh-my-pi/openai-codex-gpt-6.1-sol, at: 2026-10-12T00:00:00Z }
sources:
  - id: consumer-contract
    resource: ../architecture/location-table-formatting.md
    title: Location table presentation contract
  - id: sprite-generator
    resource: ../../../scripts/download-bulbapedia-sprites.ts
    title: Canonical Pokémon sprite downloader and offline verifier
  - id: sprite-manifest
    resource: ../../../public/pokemon-sprites/bulbagarden/manifest.json
    title: Pokémon sprite source records and SHA-1 checksums
---

# Scope and boundaries

The sprite script maintains a frontend presentation input only: locally served
artwork for table rows. It never produces encounter species, levels, rates,
source states, or their provenance; do not use it to modify dataset facts. The
rendering boundary is documented in
[Location Table Formatting](../architecture/location-table-formatting.md); the
producer contract is in the [serving architecture](../architecture/dataset-ingestion-and-area-serving.md).

# Regenerate or verify Pokémon sprites

From the repository root:

```sh
bun run scripts/download-bulbapedia-sprites.ts --check
```

This offline check requires exactly 493 base-form entries, one per species ID
1–493, and checks each local 32×32 PNG's structure, dimensions, byte count, and
SHA-1 against `public/pokemon-sprites/bulbagarden/manifest.json`.
Original Archives URLs and source timestamps remain source metadata; passing
the check proves local agreement with the manifest, not encounter facts.

To reacquire the canonical images and rewrite the manifest, omit `--check`:

```sh
bun run scripts/download-bulbapedia-sprites.ts
```

This mode contacts Bulbagarden Archives, verifies downloaded PNGs against its
metadata, and writes `public/pokemon-sprites/bulbagarden/`. These are separately
downloaded presentation assets, not sprites extracted from a hack ROM.
