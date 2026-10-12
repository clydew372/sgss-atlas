---
type: Runbook
title: Location Table Presentation Asset Maintenance
description: Regenerate or verify the revision-pinned table-format catalog and Bulbagarden presentation assets without changing encounter facts.
tags: [runbook, locations, presentation, provenance]
status: draft
generated: { by: oh-my-pi/openai-codex-gpt-6.1-sol, at: 2026-10-12T00:00:00Z }
sources:
  - id: format-generator
    resource: ../../../scripts/derive-bulbapedia-table-formats.ts
    title: Revision-pinned table format catalog generator
  - id: format-inventory
    resource: "scope: producer-local sgss-data cache at ~/.cache/sgss-data/references/bulbapedia/articles/inventory.tsv and pinned article snapshots"
    title: Bulbapedia article inventory
  - id: asset-generator
    resource: ../../../scripts/download-bulbapedia-table-assets.ts
    title: Bulbagarden table presentation asset generator and verifier
  - id: asset-manifest
    resource: ../../../public/encounter-icons/bulbagarden/manifest.json
    title: Bulbagarden image sources and checksums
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

These scripts maintain frontend presentation inputs only. The table-format
catalog styles pinned article identities; Bulbagarden assets provide local
artwork and palette metadata. Neither is the producer of encounter species,
levels, rates, source states, or their provenance. Do not use catalog or image
regeneration to modify dataset facts. The rendering boundary is documented in
[Location Table Formatting](../architecture/location-table-formatting.md); the
producer contract is in the [serving architecture](../architecture/dataset-ingestion-and-area-serving.md).

# Regenerate the table-format catalog

Run from the repository root:

```sh
bun run scripts/derive-bulbapedia-table-formats.ts
```

This reads the pinned article inventory at
`~/.cache/sgss-data/references/bulbapedia/articles/inventory.tsv`, supplemented
by cached pinned-revision wikitext under
`~/.cache/sgss-atlas/references/bulbapedia/wikitext/`, and writes
`src/bulbapediaTableFormats.json`. The producer cache and snapshots are
workstation-local prerequisites, not bundled sources; this script does not
replace or regenerate the producer's room crosswalk. It records article and
template revision identifiers and source hashes in the catalog.
When cache entries are missing, the normal generator fetches the exact pinned
article/template revision from Bulbapedia and caches it; `--check` does not
fetch missing entries and fails with the missing cache path. It is therefore
offline only when the inventory, relevant article snapshots, and all required
cached revisions/templates are present.

To compare the checked-in catalog against the locally derivable result without
writing it:

```sh
bun run scripts/derive-bulbapedia-table-formats.ts --check
```

The offline check still requires the inventory and wikitext cache. A missing
cache entry or mismatch is not permission to guess a layout or update the
catalog from unpinned article content.

# Regenerate or verify Bulbagarden presentation assets

From the repository root, download and validate the configured assets:

```sh
bun run scripts/download-bulbapedia-table-assets.ts
```

The generator writes the local icon files under
`public/encounter-icons/bulbagarden/`, their source/checksum manifest, and
`src/bulbapediaPresentation.json` containing species palettes and icon
presentation metadata. This mode contacts the configured Bulbagarden and
Bulbapedia APIs. To update palettes while retaining the existing icon files,
manifest, and source image records:

```sh
bun run scripts/download-bulbapedia-table-assets.ts --palettes-only
```

To verify local files and metadata without downloading or refreshing them:

```sh
bun run scripts/download-bulbapedia-table-assets.ts --check
```

The verifier checks the configured palette set, icon definitions and
presentation dimensions against source metadata, and each local PNG's recorded
SHA-256, byte size, and dimensions. The manifest holds source file title, URL,
description URL, source timestamp, source SHA-1, retrieved time, and local
SHA-256. Do not replace these with unrecorded external hotlinks.

# Regenerate or verify Pokémon sprites

Pokémon menu sprites use a separate script and manifest, not the table-icon
generator above. From the repository root:

```sh
bun run scripts/download-bulbapedia-sprites.ts --check
```

This offline check requires exactly 493 base-form entries, one per species ID
1–493, and checks each local 32×32 PNG's structure, dimensions, byte count, and
SHA-1 against `public/pokemon-sprites/bulbagarden/manifest.json`.
Unlike the table-icon manifest, this manifest records SHA-1, not local SHA-256.
Original Archives URLs and source timestamps remain source metadata; passing
the check proves local agreement with the manifest, not encounter facts.

To reacquire the canonical images and rewrite the manifest, omit `--check`:

```sh
bun run scripts/download-bulbapedia-sprites.ts
```

This mode contacts Bulbagarden Archives, verifies downloaded PNGs against its
metadata, and writes `public/pokemon-sprites/bulbagarden/`. These are separately
downloaded presentation assets, not sprites extracted from a hack ROM.
